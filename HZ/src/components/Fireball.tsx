import { useGLTF } from '@react-three/drei';
import { useMemo } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';

interface FireballProps {
    position: [number, number, number];
    scale?: number;
    color?: string;
    opacity?: number;
    exploded?: boolean;
}

export function Fireball({ position, scale = 1, color, opacity = 1, exploded = false }: FireballProps) {
    const { scene } = useGLTF('/fireball_vfx.glb');

    // Animate texture or rotation if needed, but for now just load the model
    // If the model has animations, we might want to play them.
    // Let's assume it's a static VFX mesh or has built-in animation we need to play?
    // User said "fireball_vfx.glb", often these have animations.

    // Let's just clone it for now.

    const clone = useMemo(() => {
        const c = scene.clone();
        c.traverse((child) => {
            if ((child as THREE.Mesh).isMesh) {
                const mesh = child as THREE.Mesh;
                const originalMat = mesh.material as THREE.MeshStandardMaterial;

                // OPTIMIZATION: Instead of cloning deeply every time, we reuse a material configuration if possible
                // However, for unique colors/opacity we need clones. 
                // The critical part for 'lag' is usually shader compilation.
                // By forcing 'transparent = true' here, we match the Preloader's compiled shader.

                // We clone to allow unique uniforms (color/opacity) per fireball instance
                mesh.material = originalMat.clone();
                const visibleMat = mesh.material as THREE.MeshStandardMaterial;
                visibleMat.transparent = true;
                visibleMat.depthWrite = false; // Optimization for transparent particles

                if (color) {
                    visibleMat.color.set(color);
                    visibleMat.emissive.set(color);
                }
            }
        });
        return c;
    }, [scene, color]);

    // Update opacity every frame or when prop changes
    useFrame((_, delta) => {
        if (clone) {
            clone.rotation.x += delta * 2;
            clone.rotation.z += delta * 2;

            // Update opacity dynamically
            clone.traverse((child) => {
                if ((child as THREE.Mesh).isMesh) {
                    const mesh = child as THREE.Mesh;
                    const mat = mesh.material as THREE.Material;
                    if (mat) {
                        mat.opacity = opacity;
                        mat.transparent = true;
                    }
                }
            });
        }
    });

    return (
        <group position={position} scale={scale}>
            <primitive object={clone} />
            {/* Add a light source for the fireball */}
            {!exploded && <pointLight distance={5} intensity={5} color={color || '#ff6600'} decay={2} />}
        </group>
    );
}

useGLTF.preload('/fireball_vfx.glb');
