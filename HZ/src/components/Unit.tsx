import { useGLTF, Html } from '@react-three/drei';
import { useMemo, useEffect, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js';
import * as THREE from 'three';

interface UnitProps {
    url: string;
    scale?: number;
    position?: [number, number, number];
    offsetZ?: number;
    offsetX?: number;
    animationName?: string;
    maxHp?: number;
    currentHp?: number;
    hpYOffset?: number;
    damage?: number;
    targetPosition?: [number, number, number]; // Position of the enemy we are attacking
    onHit?: () => void; // Callback when weapon hits enemy
    isRanged?: boolean;
    onFireProjectile?: () => void;
    onDeathComplete?: () => void;
    hideHpBar?: boolean;
    [key: string]: any;
}

export function Unit({
    url,
    scale = 1,
    position,
    offsetZ = 0,
    offsetX = 0,
    animationName,
    maxHp = 100,
    currentHp = 100,
    hpYOffset = 2,
    damage = 10,
    targetPosition: enemyPos,
    onHit,
    isRanged = false,
    onFireProjectile,
    onDeathComplete,
    hideHpBar = false,
    ...props
}: UnitProps) {
    const { scene, animations } = useGLTF(url);
    const groupRef = useRef<THREE.Group>(null);
    const targetPosition = useRef(new THREE.Vector3());
    const weaponRef = useRef<THREE.Object3D | null>(null);
    const lastHitTime = useRef<number>(0);
    const hasHitRef = useRef<boolean>(false);
    const lastHitTimestamp = useRef<number>(0);
    const hasFiredRef = useRef<boolean>(false);

    // ... existing code ...
    const { clonedScene, offset, modelHeight } = useMemo(() => {
        const clone = SkeletonUtils.clone(scene);

        // Find weapon bone/mesh for collision detection
        let foundWeapon: THREE.Object3D | null = null;
        clone.traverse((child) => {
            if (foundWeapon) return;
            const name = child.name.toLowerCase();
            if (name.includes('sword') || name.includes('weapon') || name.includes('blade') || name.includes('axe') || name.includes('tool') || name.includes('mace') || name.includes('hammer')) {
                foundWeapon = child;
            }
        });

        // Fallback to right hand if no weapon found
        if (!foundWeapon) {
            clone.traverse((child) => {
                if (foundWeapon) return;
                if (child.name.includes('RightHand')) foundWeapon = child;
            });
        }

        // Assign to ref via side-effect later, but we found it here
        // We can't assign to ref in render, so we'll do it in useEffect or just search again once.
        // Better: Search once in useEffect after clone is ready.

        // Apply scale to clone first...
        clone.scale.setScalar(scale);
        clone.updateMatrixWorld(true);

        // Calculate bounding box...
        const box = new THREE.Box3().setFromObject(clone);
        const center = box.getCenter(new THREE.Vector3());
        const size = box.getSize(new THREE.Vector3());
        const minY = box.min.y;

        clone.scale.setScalar(1);

        // Sanity check for infinite bounds (empty box)
        const isBoxEmpty = !isFinite(minY);

        // Use 0 if values are infinite (empty model)
        const calculatedOffsetX = isFinite(center.x) ? -center.x : 0;
        const calculatedOffsetZ = isFinite(center.z) ? -center.z : 0;
        const calculatedOffsetY = isFinite(minY) ? -minY : 0;

        // Warn if model seems empty (no finite bounds usually means no geometry)
        if (isBoxEmpty) {
            console.warn(`[Unit] WARNING: Model ${url} appears to have empty bounds/no geometry.`);
        }

        return {
            clonedScene: clone,
            offset: [calculatedOffsetX, calculatedOffsetY, calculatedOffsetZ] as [number, number, number],
            modelHeight: isFinite(size.y) ? size.y : 2 // Fallback height
        };
    }, [scene, scale, url]);

    // Update weapon ref once after clone
    useEffect(() => {
        let weapon: THREE.Object3D | null = null;
        clonedScene.traverse((child) => {
            if (weapon) return;
            const name = child.name.toLowerCase();
            if (name.includes('sword') || name.includes('weapon') || name.includes('blade')) weapon = child;
        });
        if (!weapon) {
            clonedScene.traverse((child) => {
                if (weapon) return;
                if (child.name.includes('RightHand')) weapon = child;
            });
        }
        weaponRef.current = weapon;
        if (weapon) console.log("Fighting with:", (weapon as THREE.Object3D).name);
    }, [clonedScene]);

    // ... (Animation logic remains unchanged) ...
    // BUT I must include it here because replace_file_content needs context or full replacement
    // I will skip the unchanged animation logic block to keep the edit clean, 
    // resuming at useFrame.

    // Animation logic
    const mixer = useMemo(() => new THREE.AnimationMixer(clonedScene), [clonedScene]);
    const currentAction = useRef<THREE.AnimationAction | null>(null);

    // 1. Mixer Lifecycle
    useEffect(() => {
        return () => { mixer.stopAllAction(); };
    }, [mixer]);



    // Handle Mixer "finished" event for Death animation
    useEffect(() => {
        const handleFinished = (e: any) => {
            const action = e.action as THREE.AnimationAction;
            // Check if this action matches our current death animation
            if (currentAction.current === action) {
                const name = action.getClip().name.toLowerCase();
                const isDeath = name.includes('death') || name.includes('die') || name.includes('dead');
                if (isDeath && onDeathComplete) {
                    onDeathComplete();
                }
            }
        };
        mixer.addEventListener('finished', handleFinished);
        return () => mixer.removeEventListener('finished', handleFinished);
    }, [mixer, onDeathComplete]);

    // Play/Fade animation
    useEffect(() => {
        if (!animations || animations.length === 0) return;

        // If 'Static', freeze at specific frame (Frame 16 approx 0.66s at 24fps)
        if (animationName === 'Static') {
            const clip = animations[0];
            if (clip) {
                mixer.stopAllAction();
                const action = mixer.clipAction(clip);
                action.reset();
                action.setEffectiveTimeScale(0); // Pause via timescale
                action.play();
                action.time = 16.0 / 24.0; // Assume 24 FPS
                mixer.update(0); // Apply immediately
                currentAction.current = action;
            }
            return;
        }

        const clip = animationName ? (animations.find(a => a.name === animationName) || animations[0]) : animations[0];

        if (clip) {
            const newAction = mixer.clipAction(clip);
            newAction.clampWhenFinished = true;
            newAction.setEffectiveTimeScale(1); // Ensure it plays at normal speed (resetting potential 0 from Static)

            // Check if death animation
            const name = clip.name.toLowerCase();
            const isDeath = name.includes('death') || name.includes('die') || name.includes('dead');

            newAction.loop = isDeath ? THREE.LoopOnce : THREE.LoopRepeat;

            if (currentAction.current === newAction) {
                if (!newAction.isRunning()) {
                    newAction.play();
                }
                // If we were Static, ensure we are at the right time (unpause effect)
                if (prevAnimationName.current === 'Static') {
                    newAction.time = 0;
                }
                prevAnimationName.current = animationName;
                return;
            }

            if (currentAction.current && currentAction.current !== newAction) {
                newAction.reset();

                // If coming from Static, start at the frozen frame
                if (prevAnimationName.current === 'Static') {
                    newAction.time = 0;
                }

                newAction.play();
                newAction.crossFadeFrom(currentAction.current, 0.2, true);
            } else {
                // First play or just new action
                if (prevAnimationName.current === 'Static') {
                    newAction.time = 0;
                }
                newAction.play();
            }
            currentAction.current = newAction;
        }
        prevAnimationName.current = animationName;
    }, [animations, mixer, animationName]);

    const lastActionTime = useRef<number>(0);
    const lastActionName = useRef<string>('');
    const prevAnimationName = useRef<string | undefined>(undefined);

    useFrame((_, delta) => {
        mixer.update(delta);

        if (position && groupRef.current) {
            targetPosition.current.set(position[0], position[1], position[2]);
            groupRef.current.position.lerp(targetPosition.current, 0.1);
        }

        const isAttackAnim = animationName?.toLowerCase().includes('attack') || animationName?.toLowerCase().includes('cast') || animationName?.toLowerCase().includes('spell') || animationName?.toLowerCase().includes('magic');

        // --- RANGED ATTACK LOGIC (Frame-based) ---
        if (isRanged && onFireProjectile && isAttackAnim && currentAction.current) {
            const time = currentAction.current.time;
            const duration = currentAction.current.getClip().duration;
            const triggerTime = duration > 0.8 ? 0.66 : duration * 0.5;

            // Detect loop reset
            if (time < lastActionTime.current) {
                hasFiredRef.current = false;
            }

            // One shot per loop
            if (!hasFiredRef.current && time >= triggerTime) {
                onFireProjectile();
                hasFiredRef.current = true;
            }

            lastActionTime.current = time;

            // Reset if animation changed
            if (lastActionName.current !== animationName) {
                lastActionTime.current = 0;
                hasFiredRef.current = false;
                lastActionName.current = animationName || '';
            }
        } else {
            lastActionTime.current = 0;
            hasFiredRef.current = false;
        }


        // --- WEAPON COLLISION LOGIC (MELEE) ---
        // Accurate 'Touching' check using Bounding Boxes
        if (!isRanged && enemyPos && onHit && weaponRef.current && isAttackAnim) {
            // 1. Define Enemy Hitbox (Approximate based on known unit size)
            // Center is enemyPos (floor level) + half height (y=1). Size is roughly 1m x 2m x 1m
            const enemyMin = new THREE.Vector3(enemyPos[0] - 0.4, 0, enemyPos[2] - 0.4);
            const enemyMax = new THREE.Vector3(enemyPos[0] + 0.4, 2.0, enemyPos[2] + 0.4);
            const enemyBox = new THREE.Box3(enemyMin, enemyMax);

            // 2. Compute Weapon Hitbox (Real-time based on animation)
            // weaponRef.current is the Sword object. We get its world-space bounding box.
            const weaponBox = new THREE.Box3();
            // setFromObject calculates tight bounds of the mesh in world space, updating with animation
            weaponBox.setFromObject(weaponRef.current);

            // 3. Check Intersection
            const isTouching = weaponBox.intersectsBox(enemyBox);

            // One-hit-per-swing logic
            const action = currentAction.current;
            if (action) {
                const time = action.time;
                const duration = action.getClip().duration;

                // Detect loop reset (time wrapped around)
                if (time < lastHitTime.current) {
                    // Start of new loop/swing
                    hasHitRef.current = false;
                }
                lastHitTime.current = time; // Reuse ref to track last frame time for loop detection

                // Prevent damage during "wind up" (first 15% of animation)
                const isWindUp = time < duration * 0.15;

                if (isTouching && !hasHitRef.current && !isWindUp) {
                    onHit();
                    hasHitRef.current = true;
                }
            } else {
                // Fallback if no action (shouldn't happen in attack anim)
                if (isTouching) {
                    const now = Date.now();
                    if (now - lastHitTimestamp.current > 800) {
                        onHit();
                        lastHitTimestamp.current = now;
                    }
                }
            }
        } else {
            // Reset state when not attacking
            hasHitRef.current = false;
            lastHitTime.current = 0;
        }
    });

    // Apply manual offset adjustments
    const finalOffset: [number, number, number] = [offset[0] + offsetX, offset[1] + (props.offsetY || 0), offset[2] + offsetZ];

    // HP calculation
    const hpPercentage = Math.max(0, Math.min(100, (currentHp / maxHp) * 100));

    return (
        <group ref={groupRef} position={position} {...props}>
            <group position={finalOffset}>
                <primitive object={clonedScene} scale={scale} />
            </group>

            {/* HP Bar */}
            {!hideHpBar && (
                <Html position={[0, modelHeight + hpYOffset, 0]} center zIndexRange={[100, 0]}>
                    <div style={{
                        display: 'flex',
                        flexDirection: 'column',
                        alignItems: 'center',
                        gap: '4px',
                        transform: 'translate3d(0,0,0)', // GPU optimize
                    }}>
                        {/* Bar Container */}
                        <div style={{
                            width: `${Math.max(60, (scale || 100) * 0.6)}px`, // Proportional width: ~80px for standard, ~110px for big units
                            height: '8px',
                            backgroundColor: 'rgba(0, 0, 0, 0.7)',
                            border: '1px solid rgba(255, 255, 255, 0.3)',
                            borderRadius: '4px',
                            overflow: 'hidden',
                            position: 'relative',
                            boxShadow: '0 2px 4px rgba(0,0,0,0.5)',
                        }}>
                            {/* Background tick marks (optional, simplified) */}

                            {/* Fill */}
                            <div style={{
                                width: `${hpPercentage}%`,
                                height: '100%',
                                background: hpPercentage > 50
                                    ? 'linear-gradient(90deg, #4CAF50 0%, #8BC34A 100%)' // Green Gradient
                                    : hpPercentage > 25
                                        ? 'linear-gradient(90deg, #FFC107 0%, #FF9800 100%)' // Orange Gradient
                                        : 'linear-gradient(90deg, #F44336 0%, #FF5252 100%)', // Red Gradient
                                transition: 'width 0.3s ease-out',
                                boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.3)'
                            }} />
                        </div>

                        {/* Text Badge */}
                        <div style={{
                            fontSize: '10px',
                            fontWeight: '800',
                            color: '#fff',
                            textShadow: '0 1px 2px #000',
                            fontFamily: 'monospace',
                            backgroundColor: 'rgba(0,0,0,0.5)',
                            padding: '1px 4px',
                            borderRadius: '3px',
                            lineHeight: '1',
                        }}>
                            {Math.ceil(currentHp)}
                        </div>
                    </div>
                </Html>
            )}
        </group>
    );
}
