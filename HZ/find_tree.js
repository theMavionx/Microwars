
const seed = 69420;
const prng = (n) => {
    let t = n + seed;
    t = (t ^ 0x05f1a605) * 0x3d7e2385;
    t = (t ^ (t >> 7)) * 0x24d86a9f;
    return ((t ^ (t >> 14)) >>> 0) / 4294967296;
};

const BOARD_SIZE = 8;
const TILE_SIZE = 2;
const BOARD_WIDTH = 16;
const islandRadius = BOARD_WIDTH * 0.85; // 13.6

const placedItems = [];
const decorationsCount = 60;

console.log("Generating decorations...");

for (let i = 0; i < decorationsCount; i++) {
    const r1 = prng(i * 73 + 1);
    const r2 = prng(i * 73 + 2);
    const r3 = prng(i * 73 + 3);

    const angle = (i * 2.4) + r1;
    const minRad = (BOARD_WIDTH / 2) + 0.5; // 8.5
    const maxRad = islandRadius - 1.0; // 12.6
    const dist = minRad + r2 * (maxRad - minRad);

    const x = Math.cos(angle) * dist;
    const z = Math.sin(angle) * dist;

    // Check board exclusion
    if (Math.abs(x) < 8.5 && Math.abs(z) < 8.5) {
        continue;
    }

    const isTooClose = (myX, myZ, myRadius) => {
        for (const item of placedItems) {
            const d = Math.sqrt(Math.pow(item.x - myX, 2) + Math.pow(item.z - myZ, 2));
            if (d < (item.r + myRadius) * 0.8) return true;
        }
        return false;
    };

    if (r3 < 0.25) {
        // Tree
        if (isTooClose(x, z, 1.0)) continue;
        placedItems.push({ x, z, r: 1.0 });
        console.log(`Tree index ${i}: x=${x.toFixed(2)}, z=${z.toFixed(2)}`);
    } else if (r3 < 0.55) {
        const rockScale = 0.4 + r1 * 0.6;
        if (isTooClose(x, z, rockScale)) continue;
        placedItems.push({ x, z, r: rockScale });
    } else if (r3 < 0.75) {
        const bushScale = 0.5 + r2 * 0.4;
        if (isTooClose(x, z, bushScale)) continue;
        placedItems.push({ x, z, r: bushScale });
    }
}
