



import React, { useRef, useEffect, useState, forwardRef, useImperativeHandle, useCallback, useLayoutEffect } from 'react';
import type { PoseData, Point, BoneSegment, Skeleton, TargetObject, DisplayMode, BlendMode } from '../core/types';
import { computeSkeleton, getParentWorldAngle, W, H, jointConstraints, clampAngle, L_ARM, L_FOREARM, L_THIGH, L_SHIN, solveIK, hierarchy, BASE_ANGLES, calculateCenterOfMass, T_POSE } from '../core/kinematics';
import { solveFabrik, getClosestJoint } from '../core/ik';
import { drawPart, drawJoints, drawJointMarkers, drawSilhouette, drawWireframe, type Skin } from './drawing';
import { getShortestAngleDelta } from '../core/interpolation';

export interface CanvasHandle {
  exportAsPng: () => void;
}

interface CanvasProps {
  pose: PoseData;
  onPoseCommit: (pose: PoseData) => void;
  onPoseUpdateWhileDragging: (pose: PoseData) => void;
  assets?: { [key: string]: string | null };
  selectedPartKey: string | null;
  onSelectPart: (key: string) => void;
  onDeselect: () => void;
  isInteractionDisabled: boolean;
  isSymmetryLocked: boolean;
  isAnchorModeEnabled: boolean;
  isGravityModeEnabled: boolean;
  onStartGravityDrag: () => void;
  onUpdateGravityPin: (pin: { id: string; pos: Point } | null) => void;
  onStopGravityDrag: (finalPose: PoseData) => void;
  isBrokenRigActive: boolean;
  referenceImage: string | null;
  displayMode: DisplayMode;
  blendMode: BlendMode;
  traceMode: boolean;
  skin: Skin;
  pendingTokens: number;
  setTotalTokens: React.Dispatch<React.SetStateAction<number>>;
  setPendingTokens: React.Dispatch<React.SetStateAction<number>>;
}

// FIX: Define the missing InteractionModifiers interface to resolve TypeScript errors.
interface InteractionModifiers {
  altKey: boolean;
  metaKey: boolean;
  shiftKey: boolean;
  ctrlKey: boolean;
  isTwoFinger: boolean;
}

// --- Theme & constants ---
const PIN_COLOR = '#FF3B30';
const PAPER_COLOR = '#F4F1DE';
const GRID_COLOR = 'rgba(59, 130, 246, 0.3)'; // Technical Blue
const GRID_SNAP = 6.25;
const JITTER_THRESHOLD = 0.01; // Dead-zone for angle changes to prevent twitching
const SMOOTHING_FACTOR = 0.08; 
const STIFF_DAMPING_FACTOR = 1.0; // Set to 1.0 for zero drift on anchored joints
const MAX_ROTATION_SPEED = 0.15; // Prevents chaotic spinning on fast drags.

// --- Interaction Helpers ---
const applyChangesWithThreshold = (currentPose: PoseData, newPose: PoseData): PoseData => {
    const updatedPose = JSON.parse(JSON.stringify(currentPose));
    const recursiveApply = (current: any, target: any, output: any) => {
        for (const key in target) {
            if (Object.prototype.hasOwnProperty.call(current, key)) {
                const currentValue = current[key];
                const targetValue = target[key];
                if (typeof targetValue === 'number' && typeof currentValue === 'number') {
                    if (Math.abs(targetValue - currentValue) > JITTER_THRESHOLD) {
                        output[key] = targetValue;
                    }
                } else if (typeof targetValue === 'object' && targetValue !== null && !Array.isArray(targetValue)) {
                    if (!output[key]) output[key] = {};
                    recursiveApply(currentValue, targetValue, output[key]);
                }
            }
        }
    };
    recursiveApply(currentPose, newPose, updatedPose);
    return updatedPose;
};

const boneToControlledAction: { [key: string]: { type: 'rotate'; joint: string; pivot: string; } } = { 
    'torso': { type: 'rotate', joint: 'torso', pivot: 'root' }, 
    'waist': { type: 'rotate', joint: 'waist', pivot: 'root' }, 
    'head': { type: 'rotate', joint: 'head', pivot: 'head' }, 
    'left.shoulder': { type: 'rotate', joint: 'left.shoulder', pivot: 'left.shoulder' }, 
    'left.elbow': { type: 'rotate', joint: 'left.elbow', pivot: 'left.elbow' }, 
    'left.hand': { type: 'rotate', joint: 'left.hand', pivot: 'left.hand' }, 
    'right.shoulder': { type: 'rotate', joint: 'right.shoulder', pivot: 'right.shoulder' }, 
    'right.elbow': { type: 'rotate', joint: 'right.elbow', pivot: 'right.elbow' }, 
    'right.hand': { type: 'rotate', joint: 'right.hand', pivot: 'right.hand' }, 
    'left.hip': { type: 'rotate', joint: 'left.hip', pivot: 'left.hip' }, 
    'left.knee': { type: 'rotate', joint: 'left.knee', pivot: 'left.knee' }, 
    'left.foot': { type: 'rotate', joint: 'left.foot', pivot: 'left.foot' }, 
    'right.hip': { type: 'rotate', joint: 'right.hip', pivot: 'right.hip' }, 
    'right.knee': { type: 'rotate', joint: 'right.knee', pivot: 'right.knee' }, 
    'right.foot': { type: 'rotate', joint: 'right.foot', pivot: 'right.foot' } 
};
const lerp = (a: number, b: number, t: number) => a * (1 - t) + b * t;
const recursiveLerp = (a: any, b: any, defaultT: number, dragMode: string | null, path = ''): any => {
    if (typeof a === 'number' && typeof b === 'number') {
        let currentT = defaultT;
        if (dragMode === 'full_body_ik' || dragMode === 'compensate_rotate') {
            const isLimbJoint = ['shoulder', 'elbow', 'hand', 'hip', 'knee', 'foot'].some(p => path.includes(p));
            if (isLimbJoint) {
                currentT = STIFF_DAMPING_FACTOR; // Apply the Stiffness Bias
            }
        }
        return lerp(a, b, currentT);
    }
    if (typeof a === 'object' && a !== null && b !== null) {
        const result: { [key: string]: any } = {};
        for (const key in a) {
            if (key in b) {
                result[key] = recursiveLerp(a[key], b[key], defaultT, dragMode, `${path}.${key}`);
            }
        }
        return result;
    }
    return b;
};
const isClose = (a: any, b: any, threshold = 0.001): boolean => { if (typeof a === 'number' && typeof b === 'number') return Math.abs(a - b) < threshold; if (typeof a === 'object' && a !== null && b !== null) return Object.keys(a).every(key => isClose(a[key], b[key], threshold)); return a === b; }
function distToSegment(p: Point, v: Point, w: Point): number { const l2 = (v.x - w.x) ** 2 + (v.y - w.y) ** 2; if (l2 === 0) return Math.hypot(p.x - v.x, p.y - v.y); let t = ((p.x - v.x) * (w.x - v.x) + (p.y - v.y) * (w.y - v.y)) / l2; t = Math.max(0, Math.min(1, t)); const proj = { x: v.x + t * (w.x - v.x), y: v.y + t * (w.y - v.y) }; return Math.hypot(p.x - proj.x, p.y - proj.y); }

const findClickedPart = (pos: Point, skeleton: Skeleton): string | null => {
    let closestKey: string | null = null;
    let minDistance = Infinity;

    skeleton.bones.forEach(bone => {
        // Use a generous width for hit testing to make selection easier
        const hitTestWidth = Math.max(bone.width / 2, 25);
        const dist = distToSegment(pos, bone.start, bone.end);
        
        if (dist < hitTestWidth && dist < minDistance) {
            minDistance = dist;
            closestKey = bone.key;
        }
    });

    return closestKey;
};

// --- Pre-computation for static elements ---
const tPoseSkeletonForStaticRender = computeSkeleton(T_POSE);
const staticGroundY = tPoseSkeletonForStaticRender.joints['left.foot'].y;


export const Canvas = forwardRef<CanvasHandle, CanvasProps>(({ pose, onPoseCommit, onPoseUpdateWhileDragging, assets, selectedPartKey, onSelectPart, onDeselect, isInteractionDisabled, isSymmetryLocked, isAnchorModeEnabled, isGravityModeEnabled, onStartGravityDrag, onUpdateGravityPin, onStopGravityDrag, isBrokenRigActive, referenceImage, displayMode, blendMode, traceMode, skin, pendingTokens, setTotalTokens, setPendingTokens }, ref) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const wrapperRef = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(1);
  const [localPose, setLocalPose] = useState<PoseData>(pose);
  const [draggedPartKey, setDraggedPartKey] = useState<string | null>(null);
  const [activePivot, setActivePivot] = useState<Point | null>(null);
  const [displayedPose, setDisplayedPose] = useState<PoseData>(pose);
  const animationFrameId = useRef<number | undefined>(undefined);
  const dragModeRef = useRef<'pan' | 'rotate' | 'ik' | 'full_body_ik' | 'compensate_rotate' | 'gravity_drag' | null>(null);
  const controlledJointRef = useRef<string | null>(null);
  const initialPoseRef = useRef<PoseData | null>(null);
  const initialMousePosRef = useRef<Point>({x: 0, y: 0});
  const [pinnedPoints, setPinnedPoints] = useState<{[key: string]: Point} | null>(null);
  const pinnedPointsRef = useRef<{[key: string]: Point} | null>(null);
  const ikDriverKeyRef = useRef<string | null>(null);
  const initialDragAngleInfo = useRef<{ mouseAngle: number; localAngle: number } | null>(null);
  const lastMouseAngleRef = useRef<number>(0);
  const [loadedImage, setLoadedImage] = useState<HTMLImageElement | null>(null);

  // --- New state for contextual UI ---
  const [angleDisplay, setAngleDisplay] = useState<{ x: number; y: number; value: number } | null>(null);

  // --- Touch State ---
  const touchStateRef = useRef<{ [id: number]: Point }>({});
  
  const draggedJointKeyRef = useRef<string | null>(null);

  useLayoutEffect(() => {
    const wrapper = wrapperRef.current;
    if (!wrapper) return;

    const observer = new ResizeObserver(entries => {
      const entry = entries[0];
      if (entry) {
        const { width, height } = entry.contentRect;
        // No padding needed as the parent now provides it.
        const scaleX = width / W;
        const scaleY = height / H;
        setScale(Math.max(0, Math.min(scaleX, scaleY)));
      }
    });

    observer.observe(wrapper);

    return () => {
      observer.disconnect();
    };
  }, []);
  
  useEffect(() => {
    if (referenceImage) {
        const img = new Image();
        img.onload = () => setLoadedImage(img);
        img.onerror = () => {
            console.error("Failed to load reference image.");
            setLoadedImage(null);
        };
        img.src = referenceImage;
    } else {
        setLoadedImage(null);
    }
  }, [referenceImage]);

  useEffect(() => { setLocalPose(pose); }, [pose]);
  useEffect(() => {
    const animate = (_time: number) => {
      setDisplayedPose(current => {
        if (isClose(current, localPose)) { animationFrameId.current = undefined; return localPose; }
        const nextPose = recursiveLerp(current, localPose, SMOOTHING_FACTOR, dragModeRef.current) as PoseData;
        animationFrameId.current = requestAnimationFrame(animate);
        return nextPose;
      });
    };
    if (!animationFrameId.current && JSON.stringify(displayedPose) !== JSON.stringify(localPose)) {
        animationFrameId.current = requestAnimationFrame(animate);
    }
    return () => { if (animationFrameId.current) cancelAnimationFrame(animationFrameId.current); animationFrameId.current = undefined; };
  }, [localPose, displayedPose]);

  const drawScene = useCallback((ctx: CanvasRenderingContext2D, isExport: boolean) => {
    ctx.clearRect(0, 0, W, H);
    ctx.fillStyle = isExport ? 'transparent' : PAPER_COLOR;
    ctx.fillRect(0, 0, W, H);
    
    const mainSkeleton = computeSkeleton(isExport ? pose : displayedPose, !isExport && isBrokenRigActive);

    const drawRefImage = () => {
        if (isExport || !loadedImage) return;
        const canvasAspect = W / H;
        const imageAspect = loadedImage.width / loadedImage.height;
        let drawWidth, drawHeight, offsetX, offsetY;
        if (imageAspect > canvasAspect) {
            drawWidth = W;
            drawHeight = W / imageAspect;
        } else {
            drawHeight = H;
            drawWidth = H * imageAspect;
        }
        offsetX = (W - drawWidth) / 2;
        offsetY = (H - drawHeight) / 2;
        ctx.drawImage(loadedImage, offsetX, offsetY, drawWidth, drawHeight);
    };

    const drawPuppet = () => {
        if (traceMode && !isExport) {
            drawSilhouette(ctx, mainSkeleton);
        } else {
            const order = ['right.hip','right.knee','right.foot','left.hip','left.knee','left.foot','waist','right.shoulder','right.elbow','right.hand','left.shoulder','left.elbow','left.hand','torso','neck','head'];
            order.forEach(key => {
                const bone = mainSkeleton.bones.find(b => b.key === key);
                if (bone) drawPart(ctx, bone, bone.key === selectedPartKey, assets?.[bone.key] ?? null, skin);
            });
        }
    };

    // --- RENDER ORDER ---
    ctx.globalCompositeOperation = 'source-over';
    ctx.filter = 'none';

    if (!isExport) {
        // Dot Grid
        const spacing = 50;
        const dotRadius = 1.5;
        ctx.fillStyle = GRID_COLOR;
        for (let x = spacing; x < W; x += spacing) {
            for (let y = spacing; y < H; y += spacing) {
                ctx.beginPath();
                ctx.arc(x, y, dotRadius, 0, 2 * Math.PI);
                ctx.fill();
            }
        }
    }

    if (displayMode === 'backdrop' && loadedImage && !isExport) {
        drawRefImage();
        drawPuppet();
    } else if (displayMode === 'projection' && loadedImage && !isExport) {
        drawPuppet();
        ctx.save();
        ctx.filter = 'blur(8px)';
        ctx.globalAlpha = 0.3;
        ctx.translate(5, 5);
        drawSilhouette(ctx, mainSkeleton, '#000000');
        ctx.restore();
        const blendMap: Record<BlendMode, GlobalCompositeOperation> = { solid: 'source-over', loom: 'difference', film: 'multiply', vivid: 'hard-light', stencil: 'destination-out' };
        ctx.globalCompositeOperation = blendMap[blendMode];
        drawRefImage();
        ctx.globalCompositeOperation = 'source-over';
    } else {
        drawPuppet();
    }

    if (!isExport) {
        // Draw static ground line
        ctx.save();
        ctx.beginPath();
        ctx.moveTo(0, staticGroundY);
        ctx.lineTo(W, staticGroundY);
        ctx.strokeStyle = '#3B82F6'; // Blue
        ctx.lineWidth = 2;
        ctx.stroke();
        ctx.restore();

        drawJointMarkers(ctx, mainSkeleton.joints);
        drawJoints(ctx, mainSkeleton.joints, pinnedPoints, dragModeRef.current);
        if (activePivot) {
            ctx.fillStyle = PIN_COLOR; ctx.beginPath(); ctx.arc(activePivot.x, activePivot.y, 6, 0, 2 * Math.PI); ctx.fill();
        }
    }
  }, [displayedPose, pose, assets, selectedPartKey, activePivot, pinnedPoints, loadedImage, displayMode, blendMode, traceMode, skin, isBrokenRigActive]);

  useEffect(() => {
    const canvas = canvasRef.current!, ctx = canvas.getContext('2d')!;
    drawScene(ctx, false);
  }, [drawScene]);

  useImperativeHandle(ref, () => ({
    exportAsPng: () => {
      const canvas = canvasRef.current;
      const ctx = canvas?.getContext('2d');
      if (!canvas || !ctx) return;
      
      drawScene(ctx, true);
      const dataURL = canvas.toDataURL('image/png');
      drawScene(ctx, false); 

      const link = document.createElement('a');
      link.download = 'pyxl-puppet.png';
      link.href = dataURL;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
    }
  }));

  const getCanvasPos = (clientX: number, clientY: number): Point => { 
    const canvas = canvasRef.current;
    if (!canvas || scale === 0) return { x: 0, y: 0 };
    const rect = canvas.getBoundingClientRect(); 
    return { x: (clientX - rect.left) / scale, y: (clientY - rect.top) / scale }; 
  };
  
  const handleInteractionStart = (pos: Point, modifiers: InteractionModifiers) => {
    if (isInteractionDisabled) return;
    const skeleton = computeSkeleton(localPose);

    if (isGravityModeEnabled) {
        const closestJoint = getClosestJoint(pos, skeleton, 40);
        if (closestJoint) {
            dragModeRef.current = 'gravity_drag';
            draggedJointKeyRef.current = closestJoint;
            onStartGravityDrag();
            onUpdateGravityPin({ id: closestJoint, pos });
        }
        return;
    }

    const finalClickedKey = findClickedPart(pos, skeleton);
    
    if (!finalClickedKey) {
        onDeselect();
        return;
    }

    onSelectPart(finalClickedKey);
    setDraggedPartKey(finalClickedKey);

    const isEndEffector = ['hand', 'foot'].some(part => finalClickedKey.includes(part));
    const isMidLimb = ['elbow', 'knee'].some(part => finalClickedKey.includes(part));
    const isCoreBody = ['head', 'torso', 'waist'].includes(finalClickedKey);
    const isLimbRoot = ['shoulder', 'hip'].some(part => finalClickedKey.includes(part));
    const isArmPart = ['hand', 'elbow', 'shoulder'].some(part => finalClickedKey.includes(part));

    let dragMode: typeof dragModeRef.current = null;

    if (isAnchorModeEnabled) {
        if (isCoreBody) dragMode = 'full_body_ik';
        else if (isArmPart) dragMode = 'ik';
        else if (finalClickedKey === 'head') dragMode = 'rotate';
    } else {
        if (isLimbRoot && (modifiers.altKey || modifiers.isTwoFinger)) dragMode = 'compensate_rotate';
        else if ((isEndEffector || isMidLimb) && (modifiers.altKey || modifiers.metaKey || modifiers.isTwoFinger)) dragMode = 'ik';
        else if (isCoreBody && (modifiers.altKey || modifiers.metaKey || modifiers.isTwoFinger)) dragMode = 'full_body_ik';
        else dragMode = 'rotate';
    }

    dragModeRef.current = dragMode;

    switch(dragMode) {
        case 'compensate_rotate': {
            controlledJointRef.current = finalClickedKey;
            const side = finalClickedKey.startsWith('left') ? 'left' : 'right';
            const isArm = finalClickedKey.includes('shoulder');
            const endEffectorKey = isArm ? `${side}.hand` : `${side}.foot`;
            const endEffectorPos = skeleton.joints[endEffectorKey];
            if (endEffectorPos) {
                const pin = { [endEffectorKey]: endEffectorPos };
                pinnedPointsRef.current = pin;
                setPinnedPoints(pin);
            }
            const pivotKey = finalClickedKey;
            const pivot = skeleton.joints[pivotKey];
            if (!pivot) return;
            setActivePivot(pivot);
            initialPoseRef.current = localPose;
            initialMousePosRef.current = pos;
            lastMouseAngleRef.current = Math.atan2(pos.y - pivot.y, pos.x - pivot.x);
            break;
        }
        case 'ik': {
            controlledJointRef.current = null;
            setActivePivot(null);
            break;
        }
        case 'full_body_ik': {
            let pinsToUse: { [key: string]: Point } = {};
            if (isAnchorModeEnabled) {
                ['left.foot', 'right.foot'].forEach(key => {
                    const jointPos = skeleton.joints[key];
                    if (jointPos) {
                        pinsToUse[key] = { x: jointPos.x, y: staticGroundY }; // Hard lock to ground line
                    }
                });
            }
            pinnedPointsRef.current = pinsToUse;
            setPinnedPoints(pinsToUse);
            initialPoseRef.current = localPose;
            initialMousePosRef.current = pos;
            setActivePivot(null);
            break;
        }
        case 'rotate': {
            const action = boneToControlledAction[finalClickedKey as keyof typeof boneToControlledAction];
            if (action?.type === 'rotate') {
                controlledJointRef.current = action.joint;
                const pivotKey = action.pivot || action.joint;
                const pivot = skeleton.joints[pivotKey];
                if (!pivot) return;
                setActivePivot(pivot);
                initialPoseRef.current = localPose;
                initialMousePosRef.current = pos;
                let initialLocalAngle = 0;
                const parts = action.joint.split('.');
                if (parts.length === 2) initialLocalAngle = (localPose as any)[parts[0]][parts[1]];
                else initialLocalAngle = (localPose as any)[action.joint];
                const initialMouseAngle = Math.atan2(pos.y - pivot.y, pos.x - pivot.x);
                initialDragAngleInfo.current = {
                    mouseAngle: initialMouseAngle,
                    localAngle: initialLocalAngle,
                };
                lastMouseAngleRef.current = initialMouseAngle;
            }
            break;
        }
    }
  };

  const handleInteractionMove = (pos: Point, modifiers: InteractionModifiers) => {
    if (dragModeRef.current === 'gravity_drag' && draggedJointKeyRef.current) {
        onUpdateGravityPin({ id: draggedJointKeyRef.current, pos });
        return;
    }
    
    if (!draggedPartKey) return;

    const skeleton = computeSkeleton(localPose);
    const targetPos = isBrokenRigActive ? pos : { x: Math.round(pos.x / GRID_SNAP) * GRID_SNAP, y: Math.round(pos.y / GRID_SNAP) * GRID_SNAP };
    switch(dragModeRef.current) {
        case 'ik': handleIk(skeleton, targetPos); break;
        case 'full_body_ik': handleFullBodyIk(pos); break;
        case 'compensate_rotate': handleCompensationRotate(pos); break;
        case 'rotate': handleRotate(skeleton, targetPos); break;
    }
  };

  const handleInteractionEnd = () => {
    if (dragModeRef.current === 'gravity_drag') {
        onStopGravityDrag(pose); // The `pose` prop is the final physical pose
        draggedJointKeyRef.current = null;
        dragModeRef.current = null;
        return;
    }
    
    setAngleDisplay(null);

    // Procedural "soft landing" in Options mode
    if (draggedPartKey && !isAnchorModeEnabled) {
        const skeleton = computeSkeleton(localPose);
        let lowestY = -Infinity;
        Object.values(skeleton.joints).forEach(j => {
            if (j.y > lowestY) lowestY = j.y;
        });
        
        const deltaY = staticGroundY - lowestY;
        const landedPose = JSON.parse(JSON.stringify(localPose));
        landedPose.offset.y += deltaY;
        
        // Add a slight knee bend for a natural landing
        landedPose.left.knee = 0.2;
        landedPose.right.knee = 0.2;

        onPoseCommit(landedPose);
    } else if (dragModeRef.current) {
        // Commit pose directly for other modes
        onPoseCommit(localPose);
    }

    setDraggedPartKey(null);
    setActivePivot(null);
    dragModeRef.current = null;
    controlledJointRef.current = null;
    initialPoseRef.current = null;
    setPinnedPoints(null);
    pinnedPointsRef.current = null;
    ikDriverKeyRef.current = null;
    initialDragAngleInfo.current = null;
  };

  const handleMouseDown = (e: React.MouseEvent) => {
    const pos = getCanvasPos(e.clientX, e.clientY);
    const modifiers = { altKey: e.altKey, metaKey: e.metaKey, shiftKey: e.shiftKey, ctrlKey: e.ctrlKey, isTwoFinger: false };
    handleInteractionStart(pos, modifiers);
  };

  const handleMouseMove = (e: React.MouseEvent) => {
    const pos = getCanvasPos(e.clientX, e.clientY);
    const modifiers = { altKey: e.altKey, metaKey: e.metaKey, shiftKey: e.shiftKey, ctrlKey: e.ctrlKey, isTwoFinger: false };
    handleInteractionMove(pos, modifiers);
  };

  const handleMouseUp = () => {
    handleInteractionEnd();
  };
  
  const handleIk = (skeleton: Skeleton, snappedPos: Point) => {
    if (!draggedPartKey) return;
    
    const side = draggedPartKey.startsWith('left') ? 'left' : 'right' as 'left' | 'right';
    const isArm = ['shoulder', 'elbow', 'hand'].some(part => draggedPartKey.includes(part));
    
    const fullChainKeys = isArm 
        ? [`${side}.shoulder`, `${side}.elbow`, `${side}.hand`]
        : [`${side}.hip`, `${side}.knee`, `${side}.foot`];
    
    const draggedPartIndex = fullChainKeys.indexOf(draggedPartKey);
    if (draggedPartIndex === -1) return;

    const ikChainKeys = fullChainKeys.slice(0, draggedPartIndex + 1);
    
    const chainPoints = ikChainKeys.map(key => skeleton.joints[key]).filter((p): p is Point => !!p);
    if (chainPoints.length !== ikChainKeys.length) return;
    
    const solvedChainPoints = solveFabrik(chainPoints, snappedPos);
    
    const newPose = JSON.parse(JSON.stringify(localPose));

    const newWorldAngles: { [key: string]: number } = {};
    const oldSkeleton = computeSkeleton(localPose); // Get old world angles for unwrapping

    for (let i = 0; i < ikChainKeys.length; i++) {
        const currentKey = ikChainKeys[i];
        const parentKey = hierarchy[currentKey]?.parent;
        if (!parentKey) continue;
        
        const parentWorldAngle = newWorldAngles[parentKey] ?? skeleton.bones.find(b => b.key === parentKey)?.angle ?? 0;

        const currentJointPos = solvedChainPoints[i];
        const nextJointPos = solvedChainPoints[i + 1];

        const targetForAngle = nextJointPos ?? snappedPos;
        const newWorldAngleRaw = Math.atan2(targetForAngle.y - currentJointPos.y, targetForAngle.x - currentJointPos.y);

        const oldBone = oldSkeleton.bones.find(b => b.key === currentKey);
        const oldWorldAngle = oldBone ? oldBone.angle : newWorldAngleRaw;
        const newWorldAngle = oldWorldAngle + getShortestAngleDelta(oldWorldAngle, newWorldAngleRaw);
        
        newWorldAngles[currentKey] = newWorldAngle;
        
        const newLocalAngle = newWorldAngle - parentWorldAngle - (BASE_ANGLES[currentKey] || 0);

        const parts = currentKey.split('.');
        if (parts.length === 2) {
            (newPose as any)[parts[0]][parts[1]] = newLocalAngle;
        } else {
            (newPose as any)[currentKey] = newLocalAngle;
        }
    }
    
    let finalPose = newPose;
    if (isSymmetryLocked) {
        const oppositeSide = side === 'left' ? 'right' : 'left';
        const oppositeKey = `${oppositeSide}${draggedPartKey.substring(draggedPartKey.indexOf('.'))}`;
        if (hierarchy[oppositeKey]) {
            const oppositeChainKeys = ikChainKeys.map(k => k.replace(side, oppositeSide));
            for (let i = 0; i < oppositeChainKeys.length; i++) {
                const key = ikChainKeys[i];
                const oppKey = oppositeChainKeys[i];
                const parts = key.split('.');
                const oppParts = oppKey.split('.');

                if(parts.length === 2 && oppParts.length === 2) {
                    const angle = (newPose as any)[parts[0]][parts[1]];
                    (finalPose as any)[oppParts[0]][oppParts[1]] = -angle;
                }
            }
        }
    }

    const filteredPose = applyChangesWithThreshold(localPose, finalPose);
    setLocalPose(filteredPose);
    onPoseUpdateWhileDragging(filteredPose);
  };
  
  const handleFullBodyIk = (pos: Point) => {
    const initialPose = initialPoseRef.current;
    const initialMouse = initialMousePosRef.current;
    const pinnedPoints = pinnedPointsRef.current;

    if (!initialPose || !initialMouse || !pinnedPoints || Object.keys(pinnedPoints).length === 0) {
        return;
    }

    const mouseDelta = { x: pos.x - initialMouse.x, y: pos.y - initialMouse.y };
    let proposedPose = JSON.parse(JSON.stringify(initialPose));
    proposedPose.offset.x += mouseDelta.x;
    proposedPose.offset.y += mouseDelta.y;

    // NAVEL CLAMPING LOGIC
    let clampedPose = proposedPose;
    for (const side of ['left', 'right'] as const) {
        const tempSkeleton = computeSkeleton(clampedPose);
        const hipPos = tempSkeleton.joints[`${side}.hip`];
        const footAnchor = pinnedPoints[`${side}.foot`];
        if (hipPos && footAnchor) {
            const dist = Math.hypot(hipPos.x - footAnchor.x, hipPos.y - footAnchor.y);
            const maxReach = L_THIGH + L_SHIN;
            if (dist > maxReach) {
                const overreach = dist - maxReach;
                const dirX = hipPos.x - footAnchor.x;
                const dirY = hipPos.y - footAnchor.y;
                // Avoid division by zero if dist is zero
                const dirMag = dist > 0 ? dist : 1;
                const normalizedDirX = dirX / dirMag;
                const normalizedDirY = dirY / dirMag;
                const correctionX = overreach * normalizedDirX;
                const correctionY = overreach * normalizedDirY;
                
                clampedPose.offset.x -= correctionX;
                clampedPose.offset.y -= correctionY;
            }
        }
    }
    proposedPose = clampedPose;
    
    const movedSkeleton = computeSkeleton(proposedPose);
    const preIKSkeleton = computeSkeleton(localPose); // Use last rendered pose for stable angle history

    (['left', 'right'] as const).forEach(side => {
        const footPinPos = pinnedPoints[`${side}.foot`];
        if (footPinPos) {
            const hipPos = movedSkeleton.joints[`${side}.hip`];
            const kneePos = movedSkeleton.joints[`${side}.knee`];

            // Get previous hip angle from pre-drag skeleton for stable unwrapping
            const prevHipBone = preIKSkeleton.bones.find(b => b.key === `${side}.hip`);
            const prevHipAngle = prevHipBone ? prevHipBone.angle : (movedSkeleton.bones.find(b => b.key === `${side}.hip`)?.angle ?? 0);

            if (hipPos && kneePos) {
                const legResult = solveIK(hipPos, footPinPos, L_THIGH, L_SHIN, kneePos, prevHipAngle);
                if (legResult) {
                    const waistAngle = movedSkeleton.bones.find(b => b.key === 'waist')?.angle ?? 0;
                    proposedPose[side].hip = legResult.angle1 - waistAngle - (BASE_ANGLES[`${side}.hip`] || 0);
                    proposedPose[side].knee = legResult.angle2;
                }
            }
        }
    });

    const filteredPose = applyChangesWithThreshold(localPose, proposedPose);
    setLocalPose(filteredPose);
    onPoseUpdateWhileDragging(filteredPose);
  };

  const handleRotate = (skeleton: Skeleton, pos: Point) => {
    if (!draggedPartKey || !activePivot || !initialDragAngleInfo.current) return;
    const jointToRotate = controlledJointRef.current;
    if (!jointToRotate) return;
    
    const currentMouseAngle = Math.atan2(pos.y - activePivot.y, pos.x - activePivot.x);
    const angleDelta = getShortestAngleDelta(lastMouseAngleRef.current, currentMouseAngle);
    lastMouseAngleRef.current = currentMouseAngle;
    
    const newPose = JSON.parse(JSON.stringify(localPose));
    const parts = jointToRotate.split('.');
    let newLocalAngle;
    
    if (parts.length === 2) {
        newLocalAngle = (newPose as any)[parts[0]][parts[1]] + angleDelta;
        (newPose as any)[parts[0]][parts[1]] = newLocalAngle;
    } else {
        newLocalAngle = (newPose as any)[jointToRotate] + angleDelta;
        (newPose as any)[jointToRotate] = newLocalAngle;
    }
    
    if (isSymmetryLocked && parts.length === 2) {
        const [side, jointName] = parts as ['left' | 'right', string];
        const oppositeSide = side === 'left' ? 'right' : 'left';
        (newPose[oppositeSide] as any)[jointName] = -newLocalAngle;
    }

    const filteredPose = applyChangesWithThreshold(localPose, newPose);
    setLocalPose(filteredPose);
    onPoseUpdateWhileDragging(filteredPose);

    setAngleDisplay({
        x: activePivot.x,
        y: activePivot.y,
        value: (newLocalAngle * 180) / Math.PI
    });
  };

  const handleCompensationRotate = (pos: Point) => {
    const controlledJoint = controlledJointRef.current;
    const initialPose = initialPoseRef.current;
    const activePivotPoint = activePivot;
    const pinnedPoints = pinnedPointsRef.current;
    if (!controlledJoint || !initialPose || !activePivotPoint || !pinnedPoints) return;
    const endEffectorKey = Object.keys(pinnedPoints)[0];
    const targetPos = pinnedPoints[endEffectorKey];
    if (!endEffectorKey || !targetPos) return;
    const currentMouseAngle = Math.atan2(pos.y - activePivotPoint.y, pos.x - activePivotPoint.y);
    let angleDiff = currentMouseAngle - lastMouseAngleRef.current;
    if (angleDiff > Math.PI) angleDiff -= 2 * Math.PI;
    else if (angleDiff < -Math.PI) angleDiff += 2 * Math.PI;
    angleDiff = Math.max(-MAX_ROTATION_SPEED, Math.min(MAX_ROTATION_SPEED, angleDiff));
    const rotationAccumulator = (initialDragAngleInfo.current?.localAngle || 0) + angleDiff;
    lastMouseAngleRef.current = currentMouseAngle;
    let tempPose = JSON.parse(JSON.stringify(initialPose));
    const parts = controlledJoint.split('.');
    let initialLocalAngle = 0;
    if (parts.length === 2) initialLocalAngle = (initialPose as any)[parts[0]][parts[1]];
    else initialLocalAngle = (initialPose as any)[controlledJoint];
    const newPrimaryLocalAngle = initialLocalAngle + rotationAccumulator;
    if (parts.length === 2) (tempPose as any)[parts[0]][parts[1]] = newPrimaryLocalAngle;
    else (tempPose as any)[controlledJoint] = newPrimaryLocalAngle;
    const tempSkeleton = computeSkeleton(tempPose);
    const side = controlledJoint.startsWith('left') ? 'left' : 'right' as 'left'|'right';
    const isArm = controlledJoint.includes('shoulder');
    const midKey = isArm ? `${side}.elbow` : `${side}.knee`;
    const midPos = tempSkeleton.joints[midKey];
    const currentEndPos = tempSkeleton.joints[endEffectorKey];
    if (!midPos || !currentEndPos) return;
    const vecCurrent = { x: currentEndPos.x - midPos.x, y: currentEndPos.y - midPos.y };
    const vecTarget = { x: targetPos.x - midPos.x, y: targetPos.y - midPos.y };
    const angleCurrent = Math.atan2(vecCurrent.y, vecCurrent.x);
    const angleTarget = Math.atan2(vecTarget.y, vecTarget.x);
    const angleCorrection = angleTarget - angleCurrent;
    const currentMidAngle = tempPose[side][isArm ? 'elbow' : 'knee'];
    const newMidAngle = currentMidAngle + angleCorrection;
    tempPose[side][isArm ? 'elbow' : 'knee'] = newMidAngle;
    
    const filteredPose = applyChangesWithThreshold(localPose, tempPose);
    setLocalPose(filteredPose);
    onPoseUpdateWhileDragging(filteredPose);
  };

  // --- Touch Event Handlers ---
  const handleTouchStart = (e: React.TouchEvent) => {
    e.preventDefault();
    const touches = e.changedTouches;

    for (let i = 0; i < touches.length; i++) {
        const touch = touches[i];
        touchStateRef.current[touch.identifier] = getCanvasPos(touch.clientX, touch.clientY);
    }
    
    const numTouches = Object.keys(touchStateRef.current).length;

    if (numTouches === 1) {
        const pos = Object.values(touchStateRef.current)[0] as Point;
        handleInteractionStart(pos, { altKey: false, metaKey: false, shiftKey: false, ctrlKey: false, isTwoFinger: false });
    } else if (numTouches === 2) {
        const touches = Object.values(touchStateRef.current) as Point[];
        const midPoint = { x: (touches[0].x + touches[1].x) / 2, y: (touches[0].y + touches[1].y) / 2 };
        handleInteractionStart(midPoint, { altKey: false, metaKey: false, shiftKey: false, ctrlKey: false, isTwoFinger: true });
    }
  };
  
  const handleTouchMove = (e: React.TouchEvent) => {
    e.preventDefault();
    const touches = e.changedTouches;

    for (let i = 0; i < touches.length; i++) {
        const touch = touches[i];
        touchStateRef.current[touch.identifier] = getCanvasPos(touch.clientX, touch.clientY);
    }

    const touchPoints = Object.values(touchStateRef.current) as Point[];

    if (touchPoints.length === 1) {
        handleInteractionMove(touchPoints[0], { altKey: false, metaKey: false, shiftKey: false, ctrlKey: false, isTwoFinger: false });
    } else if (touchPoints.length >= 2) {
        const midPoint = { x: (touchPoints[0].x + touchPoints[1].x) / 2, y: (touchPoints[0].y + touchPoints[1].y) / 2 };
        handleInteractionMove(midPoint, { altKey: false, metaKey: false, shiftKey: false, ctrlKey: false, isTwoFinger: true });
    }
  };

  const handleTouchEnd = (e: React.TouchEvent) => {
    e.preventDefault();
    
    const touches = e.changedTouches;
    for (let i = 0; i < touches.length; i++) {
        delete touchStateRef.current[touches[i].identifier];
    }
    
    const numTouches = Object.keys(touchStateRef.current).length;
    if (numTouches < 2) {
      handleInteractionEnd();
    }
    if (numTouches === 1) {
      // If we went from 2 fingers to 1, restart the interaction as a single-finger drag
      const pos = Object.values(touchStateRef.current)[0] as Point;
      handleInteractionStart(pos, { altKey: false, metaKey: false, shiftKey: false, ctrlKey: false, isTwoFinger: false });
    }
  };


  return (
    <div 
        ref={wrapperRef}
        className={`absolute inset-0 flex items-center justify-center ${isInteractionDisabled ? 'cursor-default' : 'cursor-crosshair'}`} 
        onMouseDown={handleMouseDown} 
        onMouseMove={handleMouseMove} 
        onMouseUp={handleMouseUp} 
        onMouseLeave={handleMouseUp} 
        onTouchStart={handleTouchStart}
        onTouchMove={handleTouchMove}
        onTouchEnd={handleTouchEnd}
        onTouchCancel={handleTouchEnd}
        style={{ touchAction: 'none' }}
    >
      <div 
        className="relative"
        style={{
            width: W,
            height: H,
            transform: `scale(${scale})`,
            transformOrigin: 'center',
        }}
      >
        <canvas 
          ref={canvasRef} 
          className="block absolute top-0 left-0" 
          width={W} 
          height={H} 
        />
        {angleDisplay && (
            <div 
                className="absolute bg-black/70 text-white font-mono rounded-full h-12 w-12 flex items-center justify-center text-sm pointer-events-none"
                style={{
                    left: angleDisplay.x,
                    top: angleDisplay.y,
                    transform: `translate(-50%, -50%) translate(0, -40px) scale(${1/scale})`,
                    transformOrigin: 'center bottom',
                }}
            >
                {angleDisplay.value.toFixed(0)}°
            </div>
        )}
      </div>
    </div>
  );
});
