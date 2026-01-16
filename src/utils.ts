
import type { PoseData } from './core/types';
import { computeSkeleton, W, H } from './core/kinematics';

/**
 * Performs a deep equality check between two values.
 * @param a - The first value.
 * @param b - The second value.
 * @returns True if the values are deeply equal, false otherwise.
 */
export function deepEqual(a: any, b: any): boolean {
    if (a === b) return true;

    if (a && b && typeof a === 'object' && typeof b === 'object') {
        if (a.constructor !== b.constructor) return false;

        let length, i;
        if (Array.isArray(a)) {
            length = a.length;
            if (length !== b.length) return false;
            for (i = length; i-- > 0;)
                if (!deepEqual(a[i], b[i])) return false;
            return true;
        }
        
        const keys = Object.keys(a);
        length = keys.length;
        if (length !== Object.keys(b).length) return false;

        for (i = length; i-- > 0;) {
            const key = keys[i];
            if (!b.hasOwnProperty(key) || !deepEqual(a[key], b[key])) return false;
        }

        return true;
    }

    // true if both NaN, false otherwise
    return a !== a && b !== b;
}