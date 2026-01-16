

import type { Point, PoseData, PhysicsBody, PhysicsParticle, Skeleton, PhysicsConstraint, PhysicsUpdateOptions } from './types';
import { computeSkeleton, hierarchy, W, H, BASE_ANGLES, T_POSE, PART_MASSES } from './kinematics';

// --- Simulation Constants ---
const DEFAULT_FRICTION = 0.85; // Lowered to dampen movement and reduce bounciness.
const SOLVER_ITERATIONS = 20; // Increased for higher stability with rigid constraints.
const DEFAULT_GRAVITY = { x: 0, y: 12000 }; // Tuned for a "ballistic" plop effect on the smaller model.
const STIFFNESS = 1.0; // Set to 1.0 for rigid constraints, removing elasticity.

/**
 * Creates a physics body (particles and constraints) from a static pose.
 */
export function createPhysicsBodyFromPose(pose: PoseData): PhysicsBody {
    const skeleton = computeSkeleton(pose);
    const particles: PhysicsParticle[] = [];
    const constraints: PhysicsConstraint[] = [];
    const particleMap = new Map<string, number>();

    // Create particles from joints
    Object.entries(skeleton.joints).forEach(([key, point]) => {
        const particle: PhysicsParticle = {
            id: key,
            pos: { ...point },
            prevPos: { ...point },
            mass: PART_MASSES[key] ?? PART_MASSES['default'],
        };
        particleMap.set(key, particles.length);
        particles.push(particle);
    });

    // Create constraints by walking the defined hierarchy
    Object.keys(hierarchy).forEach(parentKey => {
        const parentIndex = particleMap.get(parentKey);
        if (parentIndex === undefined) return;
        const parentParticle = particles[parentIndex];

        hierarchy[parentKey].children.forEach(childKey => {
            const childIndex = particleMap.get(childKey);
            if(childIndex === undefined) return;
            const childParticle = particles[childIndex];
            
            const restLength = Math.hypot(childParticle.pos.x - parentParticle.pos.x, childParticle.pos.y - parentParticle.pos.y);
            if (restLength > 0.1) {
                constraints.push({ particleAIndex: parentIndex, particleBIndex: childIndex, restLength });
            }
        });
    });

    return { particles, constraints, particleMap };
}

/**
 * Runs one step of the physics simulation.
 */
export function updatePhysicsBody(body: PhysicsBody, dt: number, options: PhysicsUpdateOptions = {}): void {
    const {
        friction = DEFAULT_FRICTION,
        gravity = DEFAULT_GRAVITY,
    } = options;
    
    const dtSq = dt * dt;

    // 1. Apply forces (gravity, friction) and integrate
    body.particles.forEach((p) => {
        if (p.mass === 0) return;

        const velocity = { x: (p.pos.x - p.prevPos.x) * friction, y: (p.pos.y - p.prevPos.y) * friction };
        p.prevPos = { ...p.pos };

        const accel = { x: gravity.x, y: gravity.y };
        
        p.pos.x += velocity.x + accel.x * dtSq;
        p.pos.y += velocity.y + accel.y * dtSq;
    });

    // 2. Solve constraints
    for (let i = 0; i < SOLVER_ITERATIONS; i++) {
        body.constraints.forEach(c => {
            const pA = body.particles[c.particleAIndex];
            const pB = body.particles[c.particleBIndex];
            const delta = { x: pB.pos.x - pA.pos.x, y: pB.pos.y - pA.pos.y };
            const dist = Math.hypot(delta.x, delta.y);
            if (dist < 0.001) return;
            
            const diff = (dist - c.restLength) / dist;
            const totalMass = pA.mass + pB.mass;
            if (totalMass === 0) return;
            
            const pAShare = pA.mass > 0 ? pA.mass / totalMass : 1;
            const pBShare = pB.mass > 0 ? pB.mass / totalMass : 1;

            const correctionX = delta.x * diff * STIFFNESS;
            const correctionY = delta.y * diff * STIFFNESS;

            pA.pos.x += correctionX * pBShare;
            pA.pos.y += correctionY * pBShare;
            pB.pos.x -= correctionX * pAShare;
            pB.pos.y -= correctionY * pAShare;
        });
    }

    // 3. Handle collisions with canvas boundaries
    const PARTICLE_RADIUS = 5;
    const bounds = {
        top: PARTICLE_RADIUS,
        bottom: H - PARTICLE_RADIUS,
        left: PARTICLE_RADIUS,
        right: W - PARTICLE_RADIUS,
    };

    body.particles.forEach(p => {
        // Clamp X position and nullify horizontal velocity on collision
        const clampedX = Math.max(bounds.left, Math.min(bounds.right, p.pos.x));
        if (clampedX !== p.pos.x) {
            p.pos.x = clampedX;
            p.prevPos.x = clampedX; // Stop horizontal movement
        }

        // Clamp Y position and nullify vertical velocity on collision
        const clampedY = Math.max(bounds.top, Math.min(bounds.bottom, p.pos.y));
        if (clampedY !== p.pos.y) {
            p.pos.y = clampedY;
            p.prevPos.y = clampedY; // Stop vertical movement
        }
    });
}


/**
 * Converts the physics body's particle positions back into a continuous PoseData object.
 * This version directly calculates angles from particle positions without spring dynamics.
 */
export function extractPoseFromPhysicsBody(body: PhysicsBody): PoseData {
    const newPose = JSON.parse(JSON.stringify(T_POSE));
    const worldAngles: { [key: string]: number } = {};

    const getParticlePos = (key: string): Point | undefined => {
        const index = body.particleMap.get(key);
        return index !== undefined ? body.particles[index].pos : undefined;
    };
    
    const calculateAngles = (parentKey: string, parentWorldAngle: number) => {
        hierarchy[parentKey].children.forEach(childKey => {
            const parentPos = getParticlePos(parentKey);
            const childPos = getParticlePos(childKey);

            if (parentPos && childPos) {
                const dx = childPos.x - parentPos.x;
                const dy = childPos.y - parentPos.y;
                const childWorldAngle = Math.atan2(dy, dx);
                
                const finalLocalAngle = childWorldAngle - parentWorldAngle - (BASE_ANGLES[childKey] || 0);

                // Store world angle for children to use.
                worldAngles[childKey] = childWorldAngle;

                const parts = childKey.split('.');
                if (parts.length === 2) {
                    (newPose as any)[parts[0]][parts[1]] = finalLocalAngle;
                } else {
                    (newPose as any)[childKey] = finalLocalAngle;
                }
                
                calculateAngles(childKey, childWorldAngle);
            }
        });
    };

    const rootPos = getParticlePos('root');
    const torsoPos = getParticlePos('torso');
    const waistPos = getParticlePos('waist');
    
    if (rootPos && torsoPos && waistPos) {
        const torsoWorldAngle = Math.atan2(torsoPos.y - rootPos.y, torsoPos.x - rootPos.x);
        const waistWorldAngle = Math.atan2(waistPos.y - rootPos.y, waistPos.x - rootPos.x);
        
        newPose.torso = torsoWorldAngle - (BASE_ANGLES['torso'] || 0);
        newPose.waist = waistWorldAngle - (BASE_ANGLES['waist'] || 0);

        newPose.offset.x = rootPos.x - W / 2;
        newPose.offset.y = rootPos.y - H / 2;
        
        calculateAngles('torso', torsoWorldAngle);
        calculateAngles('waist', waistWorldAngle);
    }
    
    return newPose;
}
