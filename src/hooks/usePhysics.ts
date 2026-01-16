

import { useState, useEffect, useRef, useCallback } from 'react';
import type { PoseData, PhysicsBody, Skeleton, PhysicsUpdateOptions, Point } from '../core/types';
import { createPhysicsBodyFromPose, updatePhysicsBody, extractPoseFromPhysicsBody } from '../core/physics';
import { computeSkeleton } from '../core/kinematics';

interface PhysicsOptions {
  targetPose: PoseData;
  isEnabled: boolean;
  physicsOptions?: PhysicsUpdateOptions | null;
  pinnedParticle: { id: string, pos: Point } | null;
}

export function usePhysics({ targetPose, isEnabled, physicsOptions, pinnedParticle }: PhysicsOptions): { pose: PoseData } {
    const [physicalPose, setPhysicalPose] = useState<PoseData>(targetPose);
    const physicsBodyRef = useRef<PhysicsBody | null>(null);
    const animationFrameId = useRef<number | undefined>(undefined);
    const lastTimeRef = useRef<number | undefined>(undefined);
    const latestPoseRef = useRef<PoseData>(targetPose);

    useEffect(() => {
        // This effect ensures that when physics is turned OFF, or when the timeline changes
        // while physics is off, the component displays the correct static pose.
        if (!isEnabled) {
            setPhysicalPose(targetPose);
        }
        // We also update the ref here so that if physics is toggled ON,
        // it starts from the correct, most recent pose.
        latestPoseRef.current = targetPose;
    }, [targetPose, isEnabled]);

    const animate = useCallback(() => {
        if (!physicsBodyRef.current) { return; } // Should not happen if animate is running
        
        const time = performance.now();
        const lastTime = lastTimeRef.current ?? time;
        const dt = (time - lastTime) / 1000;
        lastTimeRef.current = time;

        // Pin the particle if one is specified for user interaction
        if (pinnedParticle) {
            const particleIndex = physicsBodyRef.current.particleMap.get(pinnedParticle.id);
            if (particleIndex !== undefined) {
                const p = physicsBodyRef.current.particles[particleIndex];
                p.pos.x = pinnedParticle.pos.x;
                p.pos.y = pinnedParticle.pos.y;
                // Pinning prevPos stops its momentum, making it a true kinematic pin.
                p.prevPos.x = pinnedParticle.pos.x;
                p.prevPos.y = pinnedParticle.pos.y;
            }
        }

        if (dt > 0) {
            updatePhysicsBody(physicsBodyRef.current, Math.min(dt, 1/30), physicsOptions || {});
            const newAnimatedPose = extractPoseFromPhysicsBody(physicsBodyRef.current);
            setPhysicalPose(newAnimatedPose);
        }
        
        animationFrameId.current = requestAnimationFrame(animate);
    }, [physicsOptions, pinnedParticle]);

    useEffect(() => {
        if (isEnabled) {
            lastTimeRef.current = performance.now();
            // When physics is enabled, create the body from the *current* pose
            // which is held in latestPoseRef. This ensures a smooth transition.
            physicsBodyRef.current = createPhysicsBodyFromPose(latestPoseRef.current);
            animationFrameId.current = requestAnimationFrame(animate);
        } else {
            if (animationFrameId.current) cancelAnimationFrame(animationFrameId.current);
            animationFrameId.current = undefined;
            lastTimeRef.current = undefined;
            physicsBodyRef.current = null;
        }
        return () => { if (animationFrameId.current) cancelAnimationFrame(animationFrameId.current); };
    }, [isEnabled, animate]);

    // The state `physicalPose` holds the simulation result if enabled,
    // or the passed-in `targetPose` if disabled (set by the other useEffect).
    return { pose: physicalPose };
}
