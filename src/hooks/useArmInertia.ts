
import { useState, useEffect, useRef } from 'react';
import type { PoseData } from '../core/types';
import { getShortestAngleDelta } from '../core/interpolation';

// --- Constants for tuning ---
// How much the arms swing to counter torso rotation.
const BALANCE_FACTOR = 0.5; 
// How quickly the body moves to the target pose.
const LERP_FACTOR_BODY = 0.25;
// How quickly the arms move to the target pose (slower for lag).
const LERP_FACTOR_ARMS = 0.1;

interface ArmInertiaOptions {
    targetPose: PoseData;
    isEnabled: boolean;
}

// Custom lerp function to handle different speeds for different parts.
const inertiaLerp = (a: any, b: any, path: string = ''): any => {
    if (typeof a === 'number' && typeof b === 'number') {
        const isArm = ['left', 'right'].some(side => path.includes(side));
        const t = isArm ? LERP_FACTOR_ARMS : LERP_FACTOR_BODY;
        return a * (1 - t) + b * t;
    }
    if (typeof a === 'object' && a !== null && b !== null) {
        const result: { [key: string]: any } = {};
        for (const key in a) {
            if (key in b) {
                result[key] = inertiaLerp(a[key], b[key], `${path}.${key}`);
            }
        }
        return result;
    }
    return b;
};

export function useArmInertia({ targetPose, isEnabled }: ArmInertiaOptions): { pose: PoseData } {
    const [animatedPose, setAnimatedPose] = useState<PoseData>(targetPose);
    const prevTorsoAngleRef = useRef<number>(targetPose.torso);
    const animationFrameId = useRef<number | undefined>(undefined);
    
    // Store latest target pose in a ref to avoid re-triggering the effect
    const latestTargetPoseRef = useRef<PoseData>(targetPose);
    latestTargetPoseRef.current = targetPose;

    // When the hook is disabled, or the target pose changes externally (e.g., timeline scrub),
    // immediately snap the animated pose to the target pose.
    useEffect(() => {
        if (!isEnabled) {
            setAnimatedPose(latestTargetPoseRef.current);
            prevTorsoAngleRef.current = latestTargetPoseRef.current.torso;
        }
    }, [targetPose, isEnabled]);

    useEffect(() => {
        if (isEnabled) {
            const animate = () => {
                setAnimatedPose(currentPose => {
                    const targetPose = latestTargetPoseRef.current;

                    // Calculate torso angular velocity based on the *current* animated pose
                    const torsoAngularVelocity = getShortestAngleDelta(prevTorsoAngleRef.current, currentPose.torso);
                    prevTorsoAngleRef.current = currentPose.torso;

                    // Create a modified target pose with counter-rotation for balance
                    const modifiedTargetPose = JSON.parse(JSON.stringify(targetPose)) as PoseData;
                    const swing = torsoAngularVelocity * BALANCE_FACTOR;
                    modifiedTargetPose.left.shoulder -= swing;
                    modifiedTargetPose.right.shoulder -= swing;
                    
                    // Interpolate towards the modified target
                    return inertiaLerp(currentPose, modifiedTargetPose);
                });

                animationFrameId.current = requestAnimationFrame(animate);
            };

            animationFrameId.current = requestAnimationFrame(animate);
        }

        return () => {
            if (animationFrameId.current) {
                cancelAnimationFrame(animationFrameId.current);
                animationFrameId.current = undefined;
            }
        };
    }, [isEnabled]); // Effect that manages the animation loop depends only on isEnabled

    return { pose: isEnabled ? animatedPose : targetPose };
}
