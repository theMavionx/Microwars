import { Clone, useGLTF } from '@react-three/drei';

export function Character(props: any) {
    // Load the glb model from the public folder
    const { scene } = useGLTF('/Vartovy.glb');

    return (
        <Clone
            object={scene}
            {...props}
        />
    );
}

useGLTF.preload('/Vartovy.glb');
