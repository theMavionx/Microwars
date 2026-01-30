import { useRef, useMemo, memo } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { useGLTF } from '@react-three/drei';

export const BOARD_SIZE = 8;
export const TILE_SIZE = 2;
const BOARD_WIDTH = BOARD_SIZE * TILE_SIZE;

// Component for individual animated floating rocks
function FloatingRock({ position, size, offset }: { position: [number, number, number], size: number, offset: number }) {
    const meshRef = useRef<THREE.Mesh>(null);
    const speed = 0.5 + Math.random() * 0.5;
    const rotSpeedX = (Math.random() - 0.5) * 0.5;
    const rotSpeedY = (Math.random() - 0.5) * 0.5;

    useFrame(({ clock }) => {
        if (!meshRef.current) return;
        const time = clock.getElapsedTime();
        // Float up and down
        meshRef.current.position.y = position[1] + Math.sin(time * speed + offset) * 0.8;
        // Rotation
        meshRef.current.rotation.x = time * rotSpeedX;
        meshRef.current.rotation.y = time * rotSpeedY;
    });

    return (
        <mesh ref={meshRef} position={position} castShadow receiveShadow>
            <dodecahedronGeometry args={[size, 0]} />
            <meshStandardMaterial color="#7a7a7a" flatShading roughness={0.8} />
        </mesh>
    );
}

// Component for Clouds
function Cloud({ url, position, scale, speed, offset }: { url: string, position: [number, number, number], scale: number, speed: number, offset: number }) {
    const { scene } = useGLTF(url);
    const clone = useMemo(() => scene.clone(), [scene]);
    const groupRef = useRef<THREE.Group>(null);

    useFrame(({ clock }) => {
        if (!groupRef.current) return;
        const time = clock.getElapsedTime();
        // Float up/down and rotate slowly
        groupRef.current.position.y = position[1] + Math.sin(time * speed + offset) * 1.0;
        groupRef.current.rotation.y = time * 0.05 + offset;
    });

    return <primitive object={clone} ref={groupRef} position={position} scale={[scale, scale, scale]} />;
}

interface ChessboardProps {
    onTileClick?: (x: number, z: number) => void;
    onTileRightClick?: (x: number, z: number) => void;
    selectedTile?: [number, number] | null;
    isSpawnMode?: boolean;
}

export const Chessboard = memo(function Chessboard({ onTileClick, onTileRightClick, selectedTile: _selectedTile, isSpawnMode: _isSpawnMode }: ChessboardProps) {
    const groupRef = useRef<THREE.Group>(null);

    // Component for Low Poly Grass Clump
    const GrassClump = ({ position, seed }: { position: [number, number, number], seed: number }) => {
        const blades = [];
        const bladeCount = 3 + Math.floor((seed % 10) / 10 * 3); // 3 to 5 blades

        for (let i = 0; i < bladeCount; i++) {
            // Pseudo-random based on seed and blade index
            const r1 = ((seed * (i + 1) * 123.45) % 1);
            const r2 = ((seed * (i + 1) * 678.90) % 1);

            const angle = (i / bladeCount) * Math.PI * 2 + r1 * 1.0; // Spread out
            const lean = 0.1 + r2 * 0.3; // Lean outwards
            const height = 0.4 + r1 * 0.4;
            const width = 0.05 + r2 * 0.05;

            blades.push(
                <mesh key={`blade-${i}`} position={[Math.sin(angle) * 0.1, height / 2, Math.cos(angle) * 0.1]} rotation={[lean * Math.cos(angle), angle, lean * Math.sin(angle)]} castShadow>
                    <coneGeometry args={[width, height, 3]} />
                    <meshStandardMaterial color="#2f5928" flatShading roughness={1} />
                </mesh>
            );
        }

        return <group position={position}>{blades}</group>;
    };

    // Procedural generation of the Island (Static Geometry)
    const islandGeometry = useMemo(() => {
        const chunks = [];

        // Helper for pseudo-random numbers
        const seed = 69420;
        const prng = (n: number) => {
            let t = n + seed;
            t = (t ^ 0x05f1a605) * 0x3d7e2385;
            t = (t ^ (t >> 7)) * 0x24d86a9f;
            return ((t ^ (t >> 14)) >>> 0) / 4294967296;
        };

        // --- 1. Main Landmass (Top Layer directly under board) ---
        // Expanded width significantly to hold decorations
        // --- 1. Main Landmass (Split into Grass and Dirt) ---
        // Expanded width significantly to hold decorations
        const islandRadius = BOARD_WIDTH * 0.85;
        const grassHeight = 0.4;
        const dirtHeight = 2.1; // Total ~2.5 like before

        // Grass Layer (Top)
        chunks.push(
            <mesh key="base-layer-grass" position={[0, -grassHeight / 2, 0]} receiveShadow castShadow>
                <cylinderGeometry args={[islandRadius, islandRadius * 0.99, grassHeight, 8]} />
                <meshStandardMaterial color="#7cb342" flatShading roughness={0.8} />
            </mesh>
        );

        // Dirt Layer (Middle)
        chunks.push(
            <mesh key="base-layer-dirt" position={[0, -grassHeight - (dirtHeight / 2), 0]} receiveShadow castShadow>
                <cylinderGeometry args={[islandRadius * 0.99, islandRadius * 0.9, dirtHeight, 8]} />
                <meshStandardMaterial color="#5d4037" flatShading roughness={0.9} />
            </mesh>
        );

        // --- 2. Secondary Layer (Chunky Base) ---
        chunks.push(
            <mesh key="base-layer-2" position={[0, -4, 0]} receiveShadow castShadow>
                <cylinderGeometry args={[islandRadius * 0.85, islandRadius * 0.5, 4, 7]} />
                <meshStandardMaterial color="#555555" flatShading roughness={1} />
            </mesh>
        );

        // --- 3. Blocky Roots (Underneath) ---
        const rootCount = 12;
        for (let i = 0; i < rootCount; i++) {
            const r1 = prng(i * 10 + 1);
            const r2 = prng(i * 10 + 2);
            // Even distribution around the circle using simple division plus slight jitter
            const angle = (i / rootCount) * Math.PI * 2 + r1 * 0.5;

            const dist = (islandRadius * 0.4) + r2 * (islandRadius * 0.3);
            const height = 6 + r1 * 8;
            const width = 3 + r2 * 3;

            const x = Math.cos(angle) * dist;
            const z = Math.sin(angle) * dist;
            const yPos = -4 - height / 2;

            chunks.push(
                <mesh key={`root-${i}`} position={[x, yPos, z]} castShadow>
                    <boxGeometry args={[width, height, width]} />
                    <meshStandardMaterial color={i % 2 === 0 ? "#4a4a4a" : "#5a5a5a"} flatShading roughness={1} />
                </mesh>
            );
        }

        // --- 4. Floating Debris (Surrounding) ---
        const debrisCount = 18; // Increased count
        for (let i = 0; i < debrisCount; i++) {
            // Use Golden Angle (approx 2.39996 rad) to ensure even distribution around the circle without obvious patterns
            const angle = i * 2.39996 + prng(i * 20);

            const dist = islandRadius + 4 + prng(i * 20 + 1) * 6;
            const y = (prng(i * 20 + 2) - 0.5) * 8;
            const size = 0.4 + prng(i * 20 + 3) * 1.2;

            const x = Math.cos(angle) * dist;
            const z = Math.sin(angle) * dist;

            chunks.push(
                <FloatingRock
                    key={`debris-${i}`}
                    position={[x, y, z]}
                    size={size}
                    offset={i * 10}
                />
            );
        }

        // --- 4.5 Clouds ---
        const cloudUrls = [
            '/cloud_01_-_blacksmiths_workshop_assets.glb',
            '/cloud_02_-_blacksmiths_workshop_assets.glb',
            '/cloud_03_-_blacksmiths_workshop_assets.glb'
        ];
        // Preload urls ideally, but here we just let them load

        const cloudCount = 10;
        for (let i = 0; i < cloudCount; i++) {
            // Golden Angle for even 360 distribution
            const angle = i * 2.39996 + prng(i * 30);

            // Push much further out to avoid blocking camera even at max zoom
            // Base radius ~14. We want them way out, like 50+ units away.
            const dist = islandRadius + 55 + prng(i * 30 + 1) * 25;
            const y = 5 + prng(i * 30 + 2) * 10; // Varying height

            // Keep scale small/medium
            const scale = 1.5 + prng(i * 30 + 3) * 2.5;

            const x = Math.cos(angle) * dist;
            const z = Math.sin(angle) * dist;

            // Randomly select one of the 3 clouds
            // We use prng to pick index 0, 1, or 2
            const urlIndex = Math.floor(prng(i * 99) * 3);
            const url = cloudUrls[urlIndex];

            chunks.push(
                <Cloud
                    key={`cloud-${i}`}
                    url={url}
                    position={[x, y, z]}
                    scale={scale}
                    speed={0.15}
                    offset={i * 5}
                />
            );
        }

        // --- 5. Nature & Environment (Trees, Rocks, Ponds, Campfires) ---
        const placedItems: { x: number, z: number, r: number }[] = [];
        const decorationsCount = 60; // Increased count to account for skipped trees
        for (let i = 0; i < decorationsCount; i++) {
            const r1 = prng(i * 73 + 1);
            const r2 = prng(i * 73 + 2);
            const r3 = prng(i * 73 + 3);

            // Distribute uniformly around the circle using Golden Angle to avoid clumps
            // But randomized slightly to look organic
            const angle = (i * 2.4) + r1; // 2.4 rad ~ 137.5 deg

            // Place items in a ring outside the board but INSIDE the island edge
            // Board radius ~ 8-10. Island radius ~ 14.
            const minRad = (BOARD_WIDTH / 2) + 0.5;
            const maxRad = islandRadius - 1.0;
            const dist = minRad + r2 * (maxRad - minRad);

            const x = Math.cos(angle) * dist;
            const z = Math.sin(angle) * dist;
            const y = 0; // Surface level

            // CRITICAL CHECK: Ensure we are NOT on the board (8x8 box)
            // Board half-width is 8. Add a small margin (0.5).
            if (Math.abs(x) < 8.5 && Math.abs(z) < 8.5) {
                continue;
            }

            // Type of decoration based on random
            // Helper to check distance
            const isTooClose = (myX: number, myZ: number, myRadius: number) => {
                for (const item of placedItems) {
                    const d = Math.sqrt(Math.pow(item.x - myX, 2) + Math.pow(item.z - myZ, 2));
                    if (d < (item.r + myRadius) * 0.8) return true;
                }
                return false;
            };

            if (r3 < 0.25) {
                // Trees (Styled Pine) - Fewer, and checked for spacing visually
                const scale = 0.7 + r2 * 0.5;

                if (isTooClose(x, z, 1.0)) continue;
                placedItems.push({ x, z, r: 1.0 });

                chunks.push(
                    <group key={`tree-${i}`} position={[x, y, z]} scale={[scale, scale, scale]}>
                        {/* Sink trunk slightly into ground (-0.2 above) to fix floating */}
                        <mesh position={[0, 0.75, 0]} castShadow>
                            <cylinderGeometry args={[0.2, 0.3, 1.5, 5]} />
                            <meshStandardMaterial color="#5c4033" flatShading roughness={0.9} />
                        </mesh>
                        <mesh position={[0, 1.8, 0]} castShadow>
                            <coneGeometry args={[1.3, 1.5, 6]} />
                            <meshStandardMaterial color="#2d5a27" flatShading roughness={0.8} />
                        </mesh>
                        <mesh position={[0, 2.6, 0]} castShadow>
                            <coneGeometry args={[1.0, 1.2, 6]} />
                            <meshStandardMaterial color="#3d7a37" flatShading roughness={0.8} />
                        </mesh>
                    </group>
                );
            } else if (r3 < 0.55) {
                // Rocks - More common
                const rockScale = 0.4 + r1 * 0.6;
                if (isTooClose(x, z, rockScale)) continue;
                placedItems.push({ x, z, r: rockScale });
                chunks.push(
                    <mesh key={`rock-${i}`} position={[x, y + rockScale / 2 - 0.2, z]} rotation={[r1, r2, r3]} castShadow>
                        <dodecahedronGeometry args={[rockScale, 0]} />
                        <meshStandardMaterial color="#888888" flatShading roughness={0.7} />
                    </mesh>
                );
            } else if (r3 < 0.75) {
                // Bushes
                const bushScale = 0.5 + r2 * 0.4;
                if (isTooClose(x, z, bushScale)) continue;
                placedItems.push({ x, z, r: bushScale });
                chunks.push(
                    <mesh key={`bush-${i}`} position={[x, y + bushScale / 4 - 0.1, z]} scale={[1, 0.6, 1]} castShadow>
                        <dodecahedronGeometry args={[bushScale, 1]} />
                        <meshStandardMaterial color="#4caf50" flatShading roughness={1} />
                    </mesh>
                );
            } else if (r3 < 0.85) {
                // Small Ponds
                chunks.push(
                    <group key={`pond-${i}`} position={[x, y + 0.02, z]}>
                        <mesh rotation={[-Math.PI / 2, 0, 0]}>
                            <circleGeometry args={[0.8 + r1 * 0.6, 7]} />
                            <meshStandardMaterial color="#4fc3f7" roughness={0.2} metalness={0.1} />
                        </mesh>
                    </group>
                );
            } else if (r3 < 0.90) {
                // Rare Campfires
                chunks.push(
                    <group key={`campfire-${i}`} position={[x, y + 0.1, z]}>
                        {/* Logs */}
                        <mesh position={[0, 0.1, 0]} rotation={[0, 0, Math.PI / 4]}>
                            <cylinderGeometry args={[0.08, 0.08, 0.8, 4]} />
                            <meshStandardMaterial color="#4e342e" flatShading />
                        </mesh>
                        <mesh position={[0, 0.1, 0]} rotation={[0, Math.PI / 2, Math.PI / 4]}>
                            <cylinderGeometry args={[0.08, 0.08, 0.8, 4]} />
                            <meshStandardMaterial color="#4e342e" flatShading />
                        </mesh>
                        {/* Flame (Static geometric) */}
                        <mesh position={[0, 0.4, 0]}>
                            <octahedronGeometry args={[0.2, 0]} />
                            <meshStandardMaterial color="#ff5722" emissive="#ff5722" emissiveIntensity={2} flatShading />
                        </mesh>
                    </group>
                );
            }
        }

        // --- 6. Low Poly Grass Clumps (Chaotic Placement) ---
        const grassCount = 150; // A good amount for coverage
        for (let i = 0; i < grassCount; i++) {
            const r1 = prng(i * 45 + 1);
            const r2 = prng(i * 45 + 2);

            // Use Golden Angle for uniform distribution
            const angle = i * 2.39996 + r1;

            // Valid radius: From board edge + margin to island edge - margin
            const minRad = (BOARD_WIDTH / 2) + 0.2;
            const maxRad = islandRadius - 0.2; // Closer to edge
            const dist = minRad + r2 * (maxRad - minRad);

            const x = Math.cos(angle) * dist;
            const z = Math.sin(angle) * dist;

            // Simple exclusion: Don't place on board (already handled by radius) area
            if (Math.abs(x) < 8.2 && Math.abs(z) < 8.2) continue;

            chunks.push(
                <GrassClump key={`grass-${i}`} position={[x, 0, z]} seed={i * 99} />
            );
        }

        return chunks;
    }, []);

    // Memoize Tiles (Stone Grid)
    const tiles = useMemo(() => {
        const _tiles = [];
        for (let x = 0; x < BOARD_SIZE; x++) {
            for (let z = 0; z < BOARD_SIZE; z++) {
                const isBlack = (x + z) % 2 === 1;
                const posX = (x - BOARD_SIZE / 2 + 0.5) * TILE_SIZE;
                const posZ = (z - BOARD_SIZE / 2 + 0.5) * TILE_SIZE;

                // Simple stone colors
                const color = isBlack ? '#363636' : '#9e9e9e';

                _tiles.push(
                    <group key={`${x}-${z}`}>
                        <mesh
                            position={[posX, 0.2, posZ]} // Slightly raised above base
                            receiveShadow
                            onClick={(e) => {
                                e.stopPropagation();
                                onTileClick?.(x, z);
                            }}
                            onContextMenu={(e) => {
                                e.stopPropagation();
                                e.nativeEvent.preventDefault();
                                onTileRightClick?.(x, z);
                            }}
                        >
                            {/* Beveled or separated tiles for stone look */}
                            <boxGeometry args={[TILE_SIZE * 0.95, 0.4, TILE_SIZE * 0.95]} />
                            <meshStandardMaterial
                                color={color}
                                roughness={0.6}
                                metalness={0.1}
                                flatShading
                            />
                        </mesh>
                    </group>
                );
            }
        }
        return _tiles;
    }, [onTileClick]);

    return (
        <group ref={groupRef}>
            {/* Island Environment */}
            {islandGeometry}

            {/* Chessboard Grid */}
            {tiles}
        </group>
    );
});
