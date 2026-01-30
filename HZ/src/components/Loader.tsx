
import { useEffect, useState } from 'react';

import { Unit } from './Unit';
import { Fireball } from './Fireball';

// Component to force pre-compilation of assets by rendering them invisibly
export function Preloader({ onFinished }: { onFinished: () => void }) {
    const [mounted, setMounted] = useState(false);

    useEffect(() => {
        setMounted(true);
        // Give it a small delay to ensure at least one frame has passed with objects in scene
        // This forces shader compilation
        const timer = setTimeout(() => {
            onFinished();
        }, 5000); // 5 seconds forced loading screen to ensure stability and animation mixing 
        return () => clearTimeout(timer);
    }, [onFinished]);

    if (!mounted) return null;

    // Render one of each Unit type and a Fireball
    // We place them far away or use visible={false} (though visible=false sometimes skips compilation)
    // Safest is to place them behind the camera or scale them infinitely small but visible
    // For safety, let's put them below the board and tiny


    const hiddenProps = {
        position: [0, 0, 0] as [number, number, number], // MUST be in view! 0,0,0 is safest.
        scale: 0.001, // Microscopic but rendered
        // We force frustumCulled=false on children via a callback ref or similar technique if we could,
        // but since we rely on the Unit component, we trust '0,0,0' is in the frustum of the default camera.
        // The default camera in App.tsx looks at 0,0,0.
    };

    // We can also use a trick to force the object to be considered "always in view"
    // by adding a large bounding sphere? No, hard to do on components we don't own.
    // Placing at 0,0,0 is the most robust active-render fix.

    // Also, we need to ensure the Fireball Light is rendered.
    // The Fireball has a point light with distance 5. 

    // Constants from App.tsx (we should ideally share these, but duplication is safe for preloading)
    const DEFAULTS = {
        Knight: { url: '/Knight.glb' },
        HtoZnaHto: { url: '/sorcerer_V2.glb' },
        PEKKA: { url: '/Vartovy_V4.glb' },
        Trap: { url: '/Trap.glb' },
    };

    return (
        <group>
            {/* FORCE COMPILE ALL CRITICAL ANIMATIONS */}
            {/* Positioned AT THE CENTER so they are definitely in the camera Frustum */}

            {/* KNIGHT */}
            <Unit url={DEFAULTS.Knight.url} {...hiddenProps} animationName="Idle" />
            <Unit url={DEFAULTS.Knight.url} {...hiddenProps} animationName="Run" />
            <Unit url={DEFAULTS.Knight.url} {...hiddenProps} animationName="Attack" />

            {/* MAGE - CRITICAL FOR LAG FIX */}
            <Unit url={DEFAULTS.HtoZnaHto.url} {...hiddenProps} animationName="Idle" />
            <Unit url={DEFAULTS.HtoZnaHto.url} {...hiddenProps} animationName="Run" />
            <Unit url={DEFAULTS.HtoZnaHto.url} {...hiddenProps} animationName="Attack" />
            <Unit url={DEFAULTS.HtoZnaHto.url} {...hiddenProps} animationName="Death" />

            {/* PEKKA */}
            <Unit url={DEFAULTS.PEKKA.url} {...hiddenProps} animationName="Idle" />
            <Unit url={DEFAULTS.PEKKA.url} {...hiddenProps} animationName="Walk" />
            <Unit url={DEFAULTS.PEKKA.url} {...hiddenProps} animationName="Attack" />

            {/* TRAP */}
            <Unit url={DEFAULTS.Trap.url} {...hiddenProps} animationName="Static" />
            <Unit url={DEFAULTS.Trap.url} {...hiddenProps} animationName="Attack" />

            {/* FIREBALL - Force both normal and exploded states */}
            <Fireball position={[0, 0, 0]} scale={0.001} color="#ff6600" exploded={false} />
            <Fireball position={[0, 0, 0]} scale={0.001} color="#ff6600" exploded={true} />
        </group>
    );
}

// HTML UI for the loading screen
// HTML UI for the loading screen
export function LoaderUI() {
    // We ignore the actual 'progress' from Drei because we are forced-waiting for 2.5s anyway.
    // Instead, we simulate a smooth load that completes just as the timer ends.
    const [visualProgress, setVisualProgress] = useState(0);
    const [dots, setDots] = useState('');

    useEffect(() => {
        // Music initialization
        const audio = new Audio('/Loading.wav');
        audio.loop = true;
        const savedVolume = localStorage.getItem('gameVolume');
        const targetVolume = savedVolume ? parseFloat(savedVolume) : 0.5;

        // Start silent and fade in
        audio.volume = 0;

        audio.play().catch(e => console.log("Loading music autoplay prevented", e));

        // Fade In
        const fadeIn = setInterval(() => {
            if (audio.volume < targetVolume) {
                audio.volume = Math.min(targetVolume, audio.volume + 0.05);
            } else {
                clearInterval(fadeIn);
            }
        }, 100);

        const startTime = Date.now();
        const duration = 4800; // 5s total, finish vis at 4.8s

        // Visual Progress
        const interval = setInterval(() => {
            const elapsed = Date.now() - startTime;
            const p = Math.min(100, (elapsed / duration) * 100);
            setVisualProgress(p);

            if (p >= 100) clearInterval(interval);
        }, 16);

        // Animated dots
        const dotsInterval = setInterval(() => {
            setDots(prev => prev.length >= 3 ? '' : prev + '.');
        }, 500);

        // Fade Out Music before finish
        const fadeOutTimer = setTimeout(() => {
            const fadeOut = setInterval(() => {
                if (audio.volume > 0.05) {
                    audio.volume = Math.max(0, audio.volume - 0.05);
                } else {
                    audio.volume = 0;
                    clearInterval(fadeOut);
                }
            }, 100);
        }, 4000); // Start fading out at 4s

        return () => {
            clearInterval(interval);
            clearInterval(dotsInterval);
            clearInterval(fadeIn);
            clearTimeout(fadeOutTimer);
            audio.pause();
            audio.currentTime = 0;
        };
    }, []);

    return (
        <div style={{
            position: 'absolute',
            top: 0,
            left: 0,
            width: '100%',
            height: '100%',
            background: 'rgba(0, 0, 0, 0.9)',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 1000,
            color: 'white',
            fontFamily: "'Segoe UI', Roboto, sans-serif"
        }}>
            <h1 style={{ fontSize: '48px', marginBottom: '40px', letterSpacing: '4px', minWidth: '300px', textAlign: 'center' }}>
                LOADING{dots}
            </h1>
            <div style={{
                width: '400px',
                height: '6px',
                background: 'rgba(255, 255, 255, 0.1)',
                borderRadius: '3px',
                position: 'relative',
                overflow: 'visible' // Allow glow and text to extend outside
            }}>
                {/* Floating Percentage Text */}
                <div style={{
                    position: 'absolute',
                    left: `${visualProgress}%`,
                    top: '-30px',
                    transform: 'translateX(-50%)',
                    color: '#4a90d9',
                    fontWeight: 'bold',
                    fontSize: '16px',
                    fontFamily: 'monospace',
                    transition: 'left 0.1s linear',
                    textShadow: '0 0 10px rgba(74, 144, 217, 0.5)',
                    whiteSpace: 'nowrap'
                }}>
                    {Math.round(visualProgress)}%
                </div>

                {/* Progress Fill */}
                <div style={{
                    width: `${visualProgress}%`,
                    height: '100%',
                    background: '#4a90d9',
                    borderRadius: '3px',
                    boxShadow: '0 0 15px rgba(74, 144, 217, 0.6)',
                    transition: 'width 0.1s linear',
                    position: 'relative'
                }}>
                    {/* Glowing Head Line */}
                    <div style={{
                        position: 'absolute',
                        right: '-2px',
                        top: '-50%',
                        height: '200%',
                        width: '4px',
                        background: '#ffffff',
                        borderRadius: '2px',
                        boxShadow: '0 0 15px 2px rgba(255, 255, 255, 0.8)'
                    }} />
                </div>
            </div>
        </div>
    );
}
