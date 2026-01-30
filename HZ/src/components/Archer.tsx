import { Clone, useFBX } from '@react-three/drei';

export function Archer(props: any) {
    // Load the fbx model
    const fbx = useFBX('/archer Idle Skin.fbx');

    return (
        <Clone
            object={fbx}
            scale={0.01} // FBX models are often 100x too big
            {...props}
        />
    );
}

useFBX.preload('/archer Idle Skin.fbx');
