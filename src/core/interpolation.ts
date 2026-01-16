
import type { PoseData, InterpolationMode } from './types';

// Standard linear interpolation for positions
const lerp = (a: number, b: number, t: number): number => a * (1 - t) + b * t;

/**
 * Calculates the shortest angle difference between two angles in radians.
 * This ensures that rotations take the most direct path (e.g., from 350 to 10 degrees is a +20 degree rotation, not -340).
 * @param from - The starting angle in radians.
 * @param to - The target angle in radians.
 * @returns The shortest delta angle in radians.
 */
export function getShortestAngleDelta(from: number, to: number): number {
    let delta = to - from;
    if (delta > Math.PI) {
        delta -= 2 * Math.PI;
    } else if (delta < -Math.PI) {
        delta += 2 * Math.PI;
    }
    return delta;
}

// Interpolates angles by taking the shortest path around the circle
const lerpAngle = (a: number, b: number, t: number): number => {
    const delta = getShortestAngleDelta(a, b);
    return a + delta * t;
};

/**
 * Creates a new pose with perfectly symmetrical limb angles by averaging the left and right sides.
 * This acts as a mathematical corrective filter.
 * @param pose The input pose.
 * @returns A new, symmetrical pose.
 */
export function applySymmetryFilter(pose: PoseData): PoseData {
    const newPose = JSON.parse(JSON.stringify(pose)) as PoseData;
    
    // Symmetrical pairs should have angles that are equal in magnitude but opposite in sign.
    // e.g., left.shoulder = -right.shoulder. We enforce this by averaging their values.
    const avgShoulder = (newPose.left.shoulder - newPose.right.shoulder) / 2;
    newPose.left.shoulder = avgShoulder;
    newPose.right.shoulder = -avgShoulder;

    const avgElbow = (newPose.left.elbow - newPose.right.elbow) / 2;
    newPose.left.elbow = avgElbow;
    newPose.right.elbow = -avgElbow;

    const avgHand = (newPose.left.hand - newPose.right.hand) / 2;
    newPose.left.hand = avgHand;
    newPose.right.hand = -avgHand;

    const avgHip = (newPose.left.hip - newPose.right.hip) / 2;
    newPose.left.hip = avgHip;
    newPose.right.hip = -avgHip;

    const avgKnee = (newPose.left.knee - newPose.right.knee) / 2;
    newPose.left.knee = avgKnee;
    newPose.right.knee = -avgKnee;
    
    const avgFoot = (newPose.left.foot - newPose.right.foot) / 2;
    newPose.left.foot = avgFoot;
    newPose.right.foot = -avgFoot;
    
    return newPose;
}

// This can recursively interpolate any nested object of numbers,
// applying the correct interpolation method based on the property.
function interpolateRecursive(a: any, b: any, t: number, path: string, useShortestPath: boolean): any {
    if (typeof a === 'number' && typeof b === 'number') {
        // Use standard lerp for offset properties (positions).
        if (path.startsWith('offset.')) {
            return lerp(a, b, t);
        }
        // For angles, conditionally use shortest-path logic.
        return useShortestPath ? lerpAngle(a, b, t) : lerp(a, b, t);
    }
    if (typeof a === 'object' && a !== null && b !== null) {
        const result: { [key:string]: any } = {};
        for (const key in a) {
            if (key in b) {
                // Pass down the property path and the flag to know the context
                result[key] = interpolateRecursive(a[key], b[key], t, `${path}${key}.`, useShortestPath);
            }
        }
        return result;
    }
    return b; // Fallback for non-interpolatable types
}

export function interpolatePoses(
    poseA: PoseData, 
    poseB: PoseData, 
    t: number,
    mode: InterpolationMode = 'DIRECT'
): PoseData {
    if (mode === 'SYMMETRICAL') {
        const symmetricalA = applySymmetryFilter(poseA);
        const symmetricalB = applySymmetryFilter(poseB);
        // The "Settle" transition bypasses shortest-path logic for a direct, mechanical rotation.
        return interpolateRecursive(symmetricalA, symmetricalB, t, "", false) as PoseData;
    }
    // Standard playback uses shortest-path logic to avoid limbs wrapping the long way around.
    return interpolateRecursive(poseA, poseB, t, "", true) as PoseData;
}
