import { Sky, Environment } from '@react-three/drei';

export function Lighting() {
    return (
        <>
            {/* Bright daytime background */}
            <color attach="background" args={['#87ceeb']} />

            {/* Realistic sky */}
            <Sky sunPosition={[100, 20, 100]} />

            {/* Global illumination */}
            <ambientLight intensity={0.8} />

            {/* Strong Sun Light */}
            <directionalLight
                position={[10, 20, 10]}
                intensity={2.5}
                castShadow
                shadow-mapSize={[1024, 1024]}
            />

            {/* Fill light to soften shadows */}
            <hemisphereLight intensity={0.5} color="#ffffff" groundColor="#b97a20" />

            {/* Environment for nice reflections */}
            <Environment preset="park" />

            {/* Soft shadows on the floor */}
            {/* Environment for nice reflections */}
            <Environment preset="park" />
        </>
    );
}
