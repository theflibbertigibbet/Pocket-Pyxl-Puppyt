
import type { Point, Skeleton } from './types';

const distance = (p1: Point, p2: Point) => Math.hypot(p1.x - p2.x, p1.y - p2.y);

/**
 * Solves a multi-point kinematic chain using the FABRIK algorithm.
 * This function is a pure solver; it takes a pre-defined chain of points and a target.
 * In the application, the chain is determined by the `handleIk` function in `Canvas.tsx`,
 * which uses the `getClosestJoint` helper to identify which part the user is interacting with.
 *
 * @param chain - An array of points representing the joints of the chain.
 * @param target - The target point for the end effector.
 * @param iterations - The number of solver iterations for accuracy.
 * @param tolerance - The distance threshold to stop iterating.
 * @returns A new array of points for the solved chain.
 */
export function solveFabrik(
    chain: Point[], 
    target: Point, 
    iterations: number = 20,
    tolerance: number = 0.01
): Point[] {
    if (chain.length === 0) return [];

    const solvedChain = chain.map(p => ({ ...p }));
    const lengths: number[] = [];
    for (let i = 0; i < solvedChain.length - 1; i++) {
        lengths.push(distance(solvedChain[i], solvedChain[i+1]));
    }
    const totalLength = lengths.reduce((sum, l) => sum + l, 0);
    const root = { ...solvedChain[0] };

    const distToTarget = distance(root, target);

    // If target is out of reach, stretch the chain towards it
    if (distToTarget > totalLength) {
        for (let i = 0; i < solvedChain.length - 1; i++) {
            const r = distance(solvedChain[i], target);
            // BUG FIX: Avoid division by zero if a point is on the target
            if (r < 1e-6) continue;
            const lambda = lengths[i] / r;
            solvedChain[i+1] = {
                x: (1 - lambda) * solvedChain[i].x + lambda * target.x,
                y: (1 - lambda) * solvedChain[i].y + lambda * target.y,
            };
        }
    } else {
        // Target is reachable, run FABRIK iterations
        let endEffector = solvedChain[solvedChain.length - 1];
        let iter = 0;

        while(distance(endEffector, target) > tolerance && iter < iterations) {
            // Forward pass (from end-effector to root)
            solvedChain[solvedChain.length - 1] = { ...target };
            for (let i = solvedChain.length - 2; i >= 0; i--) {
                const r = distance(solvedChain[i], solvedChain[i+1]);
                // BUG FIX: Avoid division by zero if joints are coincident
                if (r < 1e-6) continue;
                const lambda = lengths[i] / r;
                solvedChain[i] = {
                    x: (1 - lambda) * solvedChain[i+1].x + lambda * solvedChain[i].x,
                    y: (1 - lambda) * solvedChain[i+1].y + lambda * solvedChain[i].y,
                };
            }

            // Backward pass (from root to end-effector)
            solvedChain[0] = { ...root };
            for (let i = 0; i < solvedChain.length - 1; i++) {
                const r = distance(solvedChain[i], solvedChain[i+1]);
                // BUG FIX: Avoid division by zero if joints are coincident
                if (r < 1e-6) continue;
                const lambda = lengths[i] / r;
                solvedChain[i+1] = {
                    x: (1 - lambda) * solvedChain[i].x + lambda * solvedChain[i+1].x,
                    y: (1 - lambda) * solvedChain[i].y + lambda * solvedChain[i+1].y,
                };
            }

            endEffector = solvedChain[solvedChain.length - 1];
            iter++;
        }
    }

    return solvedChain;
}

/**
 * Finds the key of the joint closest to a given point from a skeleton.
 * Excludes structural joints like 'root'.
 * @param point The target point (e.g., mouse position).
 * @param skeleton The skeleton containing all joints.
 * @param maxDist The maximum distance to consider a joint selectable.
 * @returns The key of the closest joint, or null if no joint is within range.
 */
export function getClosestJoint(point: Point, skeleton: Skeleton, maxDist: number = 30): string | null {
    let closestKey: string | null = null;
    let minDistance = Infinity;

    Object.entries(skeleton.joints).forEach(([key, jointPos]) => {
        // Exclude the root joint as it's not directly manipulable.
        if (key === 'root') return;

        const dist = Math.hypot(point.x - jointPos.x, point.y - jointPos.y);
        if (dist < maxDist && dist < minDistance) {
            minDistance = dist;
            closestKey = key;
        }
    });

    return closestKey;
}