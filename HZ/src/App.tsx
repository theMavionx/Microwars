import * as THREE from 'three';
import { Canvas, useFrame } from '@react-three/fiber';
import { OrbitControls, PerspectiveCamera, useGLTF } from '@react-three/drei';
import { Suspense, useState, useEffect, useRef, useCallback } from 'react';
import { useControls, Leva } from 'leva';
import { Chessboard, BOARD_SIZE, TILE_SIZE } from './components/Chessboard';
import { Unit } from './components/Unit';
import { Lighting } from './components/Lighting';
import { Fireball } from './components/Fireball';
import { Menu } from './components/Menu';
import { Preloader, LoaderUI } from './components/Loader';
import { TopBar } from './components/TopBar';
import { VictoryScreen } from './components/VictoryScreen';
import { useGameState, usePlacement } from './linera';
import type { Room, UnitType as BlockchainUnitType } from './linera/types';

type UnitState = 'idle' | 'running' | 'attacking' | 'victory' | 'dead';

interface GameUnit {
  id: string;
  type: 'Knight' | 'PEKKA' | 'HtoZnaHto' | 'Trap';
  team: 'Blue' | 'Red';
  worldPosition: [number, number]; // World coordinates (x, z)
  animation?: string;
  state: UnitState;
  targetId?: string;
  rotationY?: number;
  currentHp: number;
  lastAttackTime?: number;
}

interface Projectile {
  id: string;
  ownerId: string;
  targetId: string;
  position: [number, number];
  damage: number;
  color?: string;
  exploded?: boolean;
  scale?: number;
  speed?: number;
}

// Helper to get random idle animation for Knight
const getRandomKnightIdle = (animations: string[]): string => {
  const idleAnims = animations.filter(name =>
    name.toLowerCase().includes('idle') &&
    (name.includes('4') || name.includes('5'))
  );

  if (idleAnims.length === 0) {
    const fallbackIdles = animations.filter(name =>
      name.toLowerCase().includes('idle') && !name.includes('3')
    );
    if (fallbackIdles.length > 0) {
      return fallbackIdles[Math.floor(Math.random() * fallbackIdles.length)];
    }
    return animations[0] || 'None';
  }

  return idleAnims[Math.floor(Math.random() * idleAnims.length)];
};

// Initial default values - Updated offsetY to match new tile height (approx 0.4)
// Tiles are 0.4 high (y=0 to y=0.4). So units should be at least 0.4.
const DEFAULTS = {
  // Knight
  Knight: { url: '/Knight.glb', scale: 137, offsetX: 0.0, offsetZ: 0.2, offsetY: 0, hp: 900, hpYOffset: 0.1, damage: 60, visionRange: 20, attackRange: 1.5, moveSpeed: 0.1, isRanged: false, projectileSpeed: 0, attackCooldown: 1000, price: 3 },

  // Mage
  HtoZnaHto: { url: '/sorcerer_V2.glb', scale: 132, offsetX: 0.0, offsetZ: 0.0, offsetY: 0, hp: 500, hpYOffset: 0.1, damage: 120, visionRange: 20, attackRange: 5.0, moveSpeed: 0.08, isRanged: true, projectileSpeed: 0.4, attackCooldown: 1250, price: 6 },

  // PEKKA
  PEKKA: { url: '/Vartovy_V4.glb', scale: 181, offsetX: -0.1, offsetZ: 0.3, offsetY: 0, hp: 2400, hpYOffset: 0.2, damage: 180, visionRange: 20, attackRange: 1.5, moveSpeed: 0.06, isRanged: false, projectileSpeed: 0, attackCooldown: 1667, price: 12 },

  // Trap (sits lower usually, but needs to be visible on stones)
  Trap: { url: '/Trap.glb', scale: 1, offsetX: 0, offsetY: -0.3, offsetZ: 0, hp: 1, hpYOffset: 1.0, damage: 400, visionRange: 1, attackRange: 1, moveSpeed: 0, isRanged: false, projectileSpeed: 0, attackCooldown: 2000, price: 1 },
};

const getDistance = (pos1: [number, number], pos2: [number, number]): number => {
  return Math.sqrt(Math.pow(pos1[0] - pos2[0], 2) + Math.pow(pos1[1] - pos2[1], 2));
};

const getAnimationForState = (state: UnitState, unitType: string, animations: string[], currentIdle?: string): string => {
  const getIdle = () => animations.find(a => a.toLowerCase().includes('idle')) || animations[0] || 'None';

  if (unitType === 'Trap' && state === 'idle') {
    return 'Static';
  }

  switch (state) {
    case 'running':
      if (unitType === 'PEKKA') {
        const walk5 = animations.find(a => a.toLowerCase().includes('walk 5'));
        if (walk5) return walk5;
      }
      if (unitType === 'HtoZnaHto') {
        const run5 = animations.find(a => a.toLowerCase().includes('run 5'));
        if (run5) return run5;
      }
      const runAnim = animations.find(a => {
        const name = a.toLowerCase();
        return name.includes('run') || name.includes('walk') || name.includes('charge') || name.includes('sprint') || name.includes('move');
      });
      return runAnim || getIdle();
    case 'attacking':
      const attackAnim = animations.find(a => {
        const name = a.toLowerCase();
        return name.includes('attack') || name.includes('hit') || name.includes('slash') || name.includes('strike') || name.includes('cast') || name.includes('spell') || name.includes('magic') || name.includes('spike') || name.includes('trigger');
      });
      return attackAnim || getIdle();
    case 'victory':
      const winAnim = animations.find(a => {
        const name = a.toLowerCase();
        return name.includes('victory') || name.includes('win') || name.includes('cheer') || name.includes('dance') || name.includes('success');
      });
      return winAnim || getIdle();
    case 'dead':
      const deathAnim = animations.find(a => {
        const name = a.toLowerCase();
        return name.includes('death') || name.includes('die') || name.includes('dead');
      });
      return deathAnim || getIdle();
    case 'idle':
    default:
      return currentIdle || getIdle();
  }
};

type UnitType = keyof typeof DEFAULTS;
type SpawnMode = UnitType | null;

// Map blockchain unit type (UPPERCASE) to game unit type
const mapBlockchainUnitType = (type: BlockchainUnitType): UnitType => {
  switch (type) {
    case 'KNIGHT': return 'Knight';
    case 'TRAP': return 'Trap';
    case 'MAGE': return 'HtoZnaHto';
    case 'PEKA': return 'PEKKA';
    default: return 'Knight';
  }
};

// Map game unit type to blockchain unit type (UPPERCASE)
const mapGameUnitType = (type: UnitType): BlockchainUnitType => {
  switch (type) {
    case 'Knight': return 'KNIGHT';
    case 'Trap': return 'TRAP';
    case 'HtoZnaHto': return 'MAGE';
    case 'PEKKA': return 'PEKA';
    default: return 'KNIGHT';
  }
};

// Map blockchain color (BLUE/RED) to game team (Blue/Red)
const mapBlockchainColor = (color: 'BLUE' | 'RED'): 'Blue' | 'Red' => {
  return color === 'BLUE' ? 'Blue' : 'Red';
};

// Helper component to rotate the scene in lobby mode
function Rotator({ children, enabled }: { children: React.ReactNode, enabled: boolean }) {
  const groupRef = useRef<THREE.Group>(null);
  useFrame((_, delta) => {
    if (enabled && groupRef.current) {
      groupRef.current.rotation.y += delta * 0.05; // Even slower rotation speed
    } else if (!enabled && groupRef.current) {
      groupRef.current.rotation.y = 0;
    }
  });
  return <group ref={groupRef}>{children}</group>;
}

function App() {
  const [units, setUnits] = useState<GameUnit[]>([]);
  const [projectiles, setProjectiles] = useState<Projectile[]>([]);
  const unitsRef = useRef<GameUnit[]>([]);
  const [selectedUnitId, setSelectedUnitId] = useState<string | null>(null);
  const [selectedTilePos, setSelectedTilePos] = useState<[number, number] | null>(null);
  const [spawnMode, setSpawnMode] = useState<SpawnMode>(null);
  const [activeTeam, setActiveTeam] = useState<'Blue' | 'Red'>('Blue');
  const [isFighting, setIsFighting] = useState(false);
  const [winner, setWinner] = useState<'Blue' | 'Red' | null>(null);
  const [isDebugHidden, setIsDebugHidden] = useState(true);
  const [gameMode, setGameMode] = useState<'lobby' | 'loading' | 'game'>('lobby');
  const fightAudioRef = useRef<HTMLAudioElement | null>(null);
  const prepAudioRef = useRef<HTMLAudioElement | null>(null);

  // Linera blockchain state
  const [blockchainRoom, setBlockchainRoom] = useState<Room | null>(null);
  const gameState = useGameState(gameMode === 'game');
  const placement = usePlacement();
  const [isReady, setIsReady] = useState(false); // Track if we submitted placement
  const [hasSubmittedPlacement, setHasSubmittedPlacement] = useState(false);
  const [hasAddedEnemyUnits, setHasAddedEnemyUnits] = useState(false);
  const hasReportedGameEndedRef = useRef(false);
  const [showVictoryScreen, setShowVictoryScreen] = useState(false);
  const [victoryData, setVictoryData] = useState<{
    isVictory: boolean;
    hostWins: number;
    guestWins: number;
    playerName: string;
    opponentName: string;
    isHost: boolean;
  } | null>(null);

  // Round and Timer State - now driven by blockchain when available
  const [round, setRound] = useState(1);
  const [gameTimer, setGameTimer] = useState(0);
  const [countdown, setCountdown] = useState<number | null>(null);
  const [money, setMoney] = useState(15); // Default starting money

  useEffect(() => {
    if (countdown !== null && countdown > 0) {
      const timer = setTimeout(() => {
        setCountdown(prev => (prev !== null ? prev - 1 : null));
      }, 1000);
      return () => clearTimeout(timer);
    } else if (countdown === 0) {
      setIsFighting(true);
      setGameTimer(0);
      setCountdown(null);
    }
  }, [countdown]);

  // Sync blockchain state with local state
  useEffect(() => {
    // Set money based on round (managed locally, not from blockchain)
    if (gameState.round !== undefined && gameState.round !== round) {
      setRound(gameState.round);
      // Set initial coins for each round
      const roundCoins = gameState.round === 1 ? 15 : gameState.round === 2 ? 30 : 50;
      setMoney(roundCoins);
      console.log('[App] New round:', gameState.round, 'Setting coins to:', roundCoins);
    }
    // Update room state
    if (gameState.room) {
      setBlockchainRoom(gameState.room);

      // Handle game ended - show victory screen
      if (gameState.room.state === 'GAME_ENDED' && !showVictoryScreen) {
        console.log('[App] Game ended, showing victory screen');
        const isHost = activeTeam === 'Blue';
        setVictoryData({
          isVictory: gameState.room?.winner === gameState.room?.host.chainId
            ? activeTeam === 'Blue'
            : activeTeam === 'Red',
          hostWins: gameState.hostWins || 0,
          guestWins: gameState.guestWins || 0,
          playerName: isHost ? gameState.room?.host.name || 'You' : gameState.room?.guest?.name || 'You',
          opponentName: isHost ? gameState.room?.guest?.name || 'Opponent' : gameState.room?.host.name || 'Opponent',
          isHost,
        });
        setShowVictoryScreen(true);
      }
    }
    // Set activeTeam based on myColor from blockchain
    if (gameState.myColor) {
      setActiveTeam(mapBlockchainColor(gameState.myColor));
    }
  }, [gameState.round, gameState.room, gameState.myColor]);

  // Poll for enemy units when we're ready and waiting for opponent
  useEffect(() => {
    if (!isReady || isFighting) return;

    // Poll for enemy units every 1 second
    const pollInterval = setInterval(async () => {
      try {
        await gameState.fetchEnemyUnits();
      } catch (e) {
        console.error('[App] Failed to fetch enemy units:', e);
      }
    }, 1000);

    return () => clearInterval(pollInterval);
  }, [isReady, isFighting, gameState.fetchEnemyUnits]);

  // When enemy units appear and both players ready, start countdown (only once!)
  useEffect(() => {
    if (gameState.enemyUnits.length > 0 && isReady && !isFighting && countdown === null && !hasAddedEnemyUnits) {
      console.log('[App] Enemy units received, starting countdown');
      setHasAddedEnemyUnits(true); // Prevent duplicate additions
      // Convert blockchain enemy units to GameUnit format and add them
      const enemyGameUnits: GameUnit[] = gameState.enemyUnits.map((u, index) => {
        const unitType = mapBlockchainUnitType(u.unitType);
        const config = DEFAULTS[unitType];
        const worldX = (u.col - BOARD_SIZE / 2 + 0.5) * TILE_SIZE;
        const worldZ = (u.row - BOARD_SIZE / 2 + 0.5) * TILE_SIZE;
        const enemyTeam = activeTeam === 'Blue' ? 'Red' : 'Blue';
        return {
          id: `enemy_${u.id}_${index}_${Date.now()}`, // Unique ID
          type: unitType,
          team: enemyTeam as 'Blue' | 'Red',
          worldPosition: [worldX, worldZ] as [number, number],
          animation: unitType === 'Trap' ? 'Static' : 'Idle',
          state: 'idle' as UnitState,
          // Blue faces down (0), Red faces up (PI) - enemy team is opposite of us
          rotationY: enemyTeam === 'Blue' ? 0 : Math.PI,
          currentHp: config.hp,
        };
      });
      setUnits(prev => [...prev, ...enemyGameUnits]);
      setCountdown(3); // Start 3 second countdown
    }
  }, [gameState.enemyUnits, isReady, isFighting, countdown, activeTeam, hasAddedEnemyUnits]);

  // Handle submit placement (READY button)
  const handleSubmitPlacement = useCallback(async () => {
    if (hasSubmittedPlacement || placement.isSubmitting) return;

    // Convert current units to blockchain format
    const myTeamUnits = units.filter(u => u.team === activeTeam);
    const placements = myTeamUnits.map(u => {
      const col = Math.round(u.worldPosition[0] / TILE_SIZE + BOARD_SIZE / 2 - 0.5);
      const row = Math.round(u.worldPosition[1] / TILE_SIZE + BOARD_SIZE / 2 - 0.5);
      return {
        unitType: mapGameUnitType(u.type),
        row,
        col,
      };
    });

    console.log('[App] Submitting placement:', placements);
    const success = await placement.submitPlacement(placements);
    if (success) {
      setIsReady(true);
      setHasSubmittedPlacement(true);
      console.log('[App] Placement submitted successfully');
    } else {
      console.error('[App] Failed to submit placement:', placement.error);
    }
  }, [units, activeTeam, placement, hasSubmittedPlacement]);

  // Handle Menu start callback
  const handleMenuStart = useCallback((room: Room) => {
    console.log('[App] Starting game with room:', room);
    setBlockchainRoom(room);
    setRound(1);
    setIsReady(false);
    setHasSubmittedPlacement(false);
    setGameMode('loading');
  }, []);

  useEffect(() => {
    unitsRef.current = units;
  }, [units]);

  const fadeIntervalsRef = useRef<{ prep: ReturnType<typeof setInterval> | null, fight: ReturnType<typeof setInterval> | null }>({ prep: null, fight: null });

  useEffect(() => {
    const savedVolume = localStorage.getItem('gameVolume');
    const targetVolume = savedVolume ? parseFloat(savedVolume) : 0.5;

    const runFade = (
      audioRef: React.MutableRefObject<HTMLAudioElement | null>,
      shouldPlay: boolean,
      src: string,
      type: 'prep' | 'fight',
      instantStart = false
    ) => {
      // Init audio if missing
      if (!audioRef.current) {
        if (!shouldPlay) return; // Don't create if not needed
        audioRef.current = new Audio(src);
        audioRef.current.loop = true;
        audioRef.current.volume = 0;
      }
      const audio = audioRef.current;

      // Clear previous interval for this specific audio
      if (fadeIntervalsRef.current[type]) {
        clearInterval(fadeIntervalsRef.current[type]!);
      }

      if (shouldPlay) {
        if (audio.paused) audio.play().catch(e => console.warn(e));

        if (instantStart) {
          audio.volume = targetVolume;
        } else {
          fadeIntervalsRef.current[type] = setInterval(() => {
            if (audio.volume < targetVolume) {
              audio.volume = Math.min(targetVolume, audio.volume + 0.05);
            } else {
              if (fadeIntervalsRef.current[type]) clearInterval(fadeIntervalsRef.current[type]!);
            }
          }, 100);
        }
      } else {
        if (audio.paused && audio.volume === 0) return; // Already stopped

        fadeIntervalsRef.current[type] = setInterval(() => {
          if (audio.volume > 0.05) {
            audio.volume = Math.max(0, audio.volume - 0.05);
          } else {
            audio.volume = 0;
            audio.pause();
            audio.currentTime = 0;
            if (fadeIntervalsRef.current[type]) clearInterval(fadeIntervalsRef.current[type]!);
          }
        }, 100);
      }
    };

    if (gameMode === 'game') {
      runFade(prepAudioRef, !isFighting, '/Preparation.mp3', 'prep');
      runFade(fightAudioRef, isFighting, '/Fight.mp3', 'fight', true); // TRUE = Instant Start
    } else {
      runFade(prepAudioRef, false, '/Preparation.mp3', 'prep');
      runFade(fightAudioRef, false, '/Fight.mp3', 'fight');
    }

    return () => {
      // We do NOT clear intervals here because fading might continue while effect re-runs?
      // Actually we SHOULD clear usage of vars, but we want the fade to persist across quick toggles?
      // Ideally we cleanup intervals when component unmounts.
    };
  }, [gameMode, isFighting]);

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      if (prepAudioRef.current) prepAudioRef.current.pause();
      if (fightAudioRef.current) fightAudioRef.current.pause();
    };
  }, []);

  // Function to delete selected unit and refund money
  const deleteSelectedUnit = useCallback(() => {
    if (!selectedUnitId || isFighting) return;

    const unitToDelete = units.find(u => u.id === selectedUnitId);
    if (!unitToDelete) return;

    // Only allow deleting own team units during setup
    if (unitToDelete.team !== activeTeam) return;

    // Refund the unit cost
    const config = getUnitConfig(unitToDelete.type);
    setMoney(prev => prev + config.price);

    // Remove the unit
    setUnits(prev => prev.filter(u => u.id !== selectedUnitId));
    setSelectedUnitId(null);
    console.log('[App] Deleted unit:', unitToDelete.type, 'refunded:', config.price);
  }, [selectedUnitId, isFighting, units, activeTeam]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.ctrlKey && e.key === '\\') {
        setIsDebugHidden(prev => !prev);
      }
      const target = e.target as HTMLElement;
      if (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA') return;

      if (e.key === '1') setSpawnMode('Knight');
      if (e.key === '2') setSpawnMode('HtoZnaHto');
      if (e.key === '3') setSpawnMode('PEKKA');
      if (e.key === '4') setSpawnMode('Trap');
      if (e.key.toLowerCase() === 'r') setActiveTeam('Red');
      if (e.key.toLowerCase() === 'b') setActiveTeam('Blue');
      if (e.key.toLowerCase() === 'f') setIsFighting(prev => !prev);

      // Delete selected unit with Delete, Backspace, or X key
      if (e.key === 'Delete' || e.key === 'Backspace' || e.key.toLowerCase() === 'x') {
        e.preventDefault();
        deleteSelectedUnit();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [deleteSelectedUnit]);

  const knightData = useGLTF(DEFAULTS.Knight.url);
  const pekkaData = useGLTF(DEFAULTS.PEKKA.url);
  const htoData = useGLTF(DEFAULTS.HtoZnaHto.url);
  const trapData = useGLTF(DEFAULTS.Trap.url);

  const knightAnims = knightData.animations.map(a => a.name);
  const pekkaAnims = pekkaData.animations.map(a => a.name);
  const htoAnims = htoData.animations.map(a => a.name);
  const trapAnims = trapData.animations.map(a => a.name);

  const knightConfig = useControls('Knight Settings', {
    scale: { value: DEFAULTS.Knight.scale, min: 10, max: 300, step: 1 },
    offsetX: { value: DEFAULTS.Knight.offsetX, min: -3, max: 3, step: 0.1 },
    offsetZ: { value: DEFAULTS.Knight.offsetZ, min: -3, max: 3, step: 0.1 },
    hp: { value: DEFAULTS.Knight.hp, min: 10, max: 2000, step: 10 },
    hpYOffset: { value: DEFAULTS.Knight.hpYOffset, min: -5, max: 10, step: 0.1 },
    damage: { value: DEFAULTS.Knight.damage, min: 0, max: 500, step: 1 },
    moveSpeed: { value: DEFAULTS.Knight.moveSpeed, min: 0.01, max: 0.5, step: 0.01 },
    visionRange: { value: DEFAULTS.Knight.visionRange, min: 1, max: 20, step: 0.5 },
    attackRange: { value: DEFAULTS.Knight.attackRange, min: 0.5, max: 5, step: 0.1 },
    attackCooldown: { value: DEFAULTS.Knight.attackCooldown, min: 100, max: 3000, step: 50 },
    animation: { options: ['Auto', ...knightAnims] }
  });

  const pekkaConfig = useControls('PEKKA Settings', {
    scale: { value: DEFAULTS.PEKKA.scale, min: 10, max: 300, step: 1 },
    offsetX: { value: DEFAULTS.PEKKA.offsetX, min: -3, max: 3, step: 0.1 },
    offsetZ: { value: DEFAULTS.PEKKA.offsetZ, min: -3, max: 3, step: 0.1 },
    hp: { value: DEFAULTS.PEKKA.hp, min: 10, max: 5000, step: 10 },
    hpYOffset: { value: DEFAULTS.PEKKA.hpYOffset, min: -5, max: 10, step: 0.1 },
    damage: { value: DEFAULTS.PEKKA.damage, min: 0, max: 500, step: 1 },
    moveSpeed: { value: DEFAULTS.PEKKA.moveSpeed, min: 0.01, max: 0.5, step: 0.01 },
    visionRange: { value: DEFAULTS.PEKKA.visionRange, min: 1, max: 20, step: 0.5 },
    attackRange: { value: DEFAULTS.PEKKA.attackRange, min: 0.5, max: 5, step: 0.1 },
    attackCooldown: { value: DEFAULTS.PEKKA.attackCooldown, min: 100, max: 3000, step: 50 },
    animation: { options: ['Auto', ...pekkaAnims] }
  });

  const htoConfig = useControls('HtoZnaHto Settings', {
    scale: { value: DEFAULTS.HtoZnaHto.scale, min: 10, max: 300, step: 1 },
    offsetX: { value: DEFAULTS.HtoZnaHto.offsetX, min: -3, max: 3, step: 0.1 },
    offsetZ: { value: DEFAULTS.HtoZnaHto.offsetZ, min: -3, max: 3, step: 0.1 },
    hp: { value: DEFAULTS.HtoZnaHto.hp, min: 10, max: 2000, step: 10 },
    hpYOffset: { value: DEFAULTS.HtoZnaHto.hpYOffset, min: -5, max: 10, step: 0.1 },
    damage: { value: DEFAULTS.HtoZnaHto.damage, min: 0, max: 500, step: 1 },
    moveSpeed: { value: DEFAULTS.HtoZnaHto.moveSpeed, min: 0.01, max: 0.5, step: 0.01 },
    visionRange: { value: DEFAULTS.HtoZnaHto.visionRange, min: 1, max: 20, step: 0.5 },
    attackRange: { value: DEFAULTS.HtoZnaHto.attackRange, min: 0.5, max: 5, step: 0.1 },
    projectileSpeed: { value: DEFAULTS.HtoZnaHto.projectileSpeed || 0.25, min: 0.05, max: 2.0, step: 0.05 },
    attackCooldown: { value: DEFAULTS.HtoZnaHto.attackCooldown, min: 100, max: 3000, step: 50 },
    animation: { options: ['Auto', ...htoAnims] }
  });

  const trapConfig = useControls('Trap Settings', {
    scale: { value: DEFAULTS.Trap.scale, min: 0.1, max: 10, step: 0.1 },
    offsetX: { value: DEFAULTS.Trap.offsetX, min: -3, max: 3, step: 0.1 },
    offsetY: { value: (DEFAULTS.Trap as any).offsetY || 0, min: -2, max: 2, step: 0.1 },
    offsetZ: { value: DEFAULTS.Trap.offsetZ, min: -3, max: 3, step: 0.1 },
    hp: { value: DEFAULTS.Trap.hp, min: 1, max: 1000, step: 1 },
    hpYOffset: { value: DEFAULTS.Trap.hpYOffset, min: -5, max: 10, step: 0.1 },
    damage: { value: DEFAULTS.Trap.damage, min: 0, max: 1000, step: 1 },
    attackRange: { value: DEFAULTS.Trap.attackRange, min: 0.1, max: 2, step: 0.1 },
    attackCooldown: { value: DEFAULTS.Trap.attackCooldown, min: 100, max: 5000, step: 50 },
    animation: { options: ['Auto', ...trapAnims] }
  });

  const { victoryDuration } = useControls('Game Settings', {
    victoryDuration: { value: 5000, min: 1000, max: 10000, step: 500, label: 'Victory Reset Time (ms)' }
  });

  const getUnitConfig = (type: UnitType) => {
    switch (type) {
      case 'Knight': return { ...DEFAULTS.Knight, ...knightConfig };
      case 'PEKKA': return { ...DEFAULTS.PEKKA, ...pekkaConfig };
      case 'HtoZnaHto': return { ...DEFAULTS.HtoZnaHto, ...htoConfig };
      case 'Trap': return { ...DEFAULTS.Trap, ...trapConfig };
    }
  };

  const labels = { Knight: '⚔️', PEKKA: '🤖', HtoZnaHto: '👻', Trap: '🪤' };
  const displayNames = { Knight: 'Knight', PEKKA: 'Vartovy', HtoZnaHto: 'Sorcerer', Trap: 'Trap' };
  const getAnimsForType = (type: UnitType) => {
    switch (type) {
      case 'Knight': return knightAnims;
      case 'PEKKA': return pekkaAnims;
      case 'HtoZnaHto': return htoAnims;
      case 'Trap': return trapAnims;
    }
  };

  const handleUnitHit = (attackerId: string, targetId: string) => {
    setUnits(prev => prev.map(u => {
      if (u.id === targetId) {
        const attacker = prev.find(a => a.id === attackerId);
        if (attacker) {
          const attackerConfig = getUnitConfig(attacker.type);
          return { ...u, currentHp: Math.max(0, u.currentHp - attackerConfig.damage) };
        }
      }
      return u;
    }));
  };

  const processedProjectileIds = useRef<Set<string>>(new Set());

  useEffect(() => {
    let victoryHandled = false;
    const gameLoop = setInterval(() => {
      if (!isFighting) {
        if (winner) return;
        return;
      }

      if (victoryHandled) return;

      setGameTimer(prev => prev + 0.016); // Roughly add delta time (16ms)

      setUnits(prevUnits => {
        if (prevUnits.length < 2) return prevUnits;
        // Exclude Traps from win condition - only count actual combat units
        const blueUnits = prevUnits.filter(u => u.team === 'Blue' && u.currentHp > 0 && u.state !== 'dead' && u.type !== 'Trap');
        const redUnits = prevUnits.filter(u => u.team === 'Red' && u.currentHp > 0 && u.state !== 'dead' && u.type !== 'Trap');

        if (blueUnits.length === 0 || redUnits.length === 0) {
          victoryHandled = true;
          const winningTeam = blueUnits.length > 0 ? 'Blue' : 'Red';
          setIsFighting(false);
          setWinner(winningTeam);

          // Report game result to blockchain (only once!)
          if (blockchainRoom && !hasReportedGameEndedRef.current) {
            hasReportedGameEndedRef.current = true;
            const winnerChainId = winningTeam === 'Blue'
              ? blockchainRoom.host.chainId
              : (blockchainRoom.guest?.chainId || blockchainRoom.host.chainId);
            console.log('[App] Reporting game ended, winner team:', winningTeam, 'chainId:', winnerChainId);
            placement.reportGameEnded(winnerChainId).catch(e =>
              console.error('[App] Failed to report game ended:', e)
            );
          }

          const finalStateUnits = prevUnits.map(u => {
            if (u.currentHp <= 0) {
              const anims = getAnimsForType(u.type);
              return { ...u, state: 'dead' as UnitState, animation: getAnimationForState('dead', u.type, anims) };
            }
            if (u.team === winningTeam) {
              const anims = getAnimsForType(u.type);
              return { ...u, state: 'victory' as UnitState, animation: getAnimationForState('victory', u.type, anims), targetId: undefined };
            }
            return u;
          });
          setTimeout(() => {
            setUnits([]);
            setProjectiles([]);
            setWinner(null);
            // Reset local state - blockchain will handle round advancement
            setIsReady(false);
            setHasSubmittedPlacement(false);
            setHasAddedEnemyUnits(false);
            hasReportedGameEndedRef.current = false;
            setGameTimer(0);
            processedProjectileIds.current.clear();
            // Round will be updated from blockchain state sync
          }, victoryDuration);
          return finalStateUnits;
        }

        const currentTime = Date.now();
        const trapDamageMap = new Map<string, number>();
        const trapsToTrigger = new Map<string, string>();
        const trapsToReset = new Set<string>(); // Traps that dealt damage and should return to idle

        const traps = prevUnits.filter(u => u.type === 'Trap' && u.state !== 'dead');
        traps.forEach(trap => {
          const trapConfig = getUnitConfig('Trap');
          const TRAP_COOLDOWN = 1500; // 1.5 seconds between activations

          if (trap.state !== 'attacking') {
            // Check if cooldown has passed
            const timeSinceLastAttack = currentTime - (trap.lastAttackTime || 0);
            if (timeSinceLastAttack >= TRAP_COOLDOWN) {
              const potentialVictims = prevUnits.filter(u => u.team !== trap.team && u.currentHp > 0 && u.state !== 'dead');
              for (const victim of potentialVictims) {
                const dist = getDistance(trap.worldPosition, victim.worldPosition);
                if (dist < (trapConfig.attackRange || 0.5)) {
                  trapsToTrigger.set(trap.id, victim.id);
                  break;
                }
              }
            }
          } else {
            const timeSinceTrigger = currentTime - (trap.lastAttackTime || 0);
            const DAMAGE_DELAY = 250;
            if (timeSinceTrigger >= DAMAGE_DELAY) {
              // Deal damage to nearby enemies
              const potentialVictims = prevUnits.filter(u => u.team !== trap.team && u.currentHp > 0 && u.state !== 'dead');
              for (const victim of potentialVictims) {
                const dist = getDistance(trap.worldPosition, victim.worldPosition);
                if (dist < ((trapConfig.attackRange || 0.5) + 1.5)) {
                  const current = trapDamageMap.get(victim.id) || 0;
                  trapDamageMap.set(victim.id, current + trapConfig.damage);
                }
              }
              // Mark trap to return to idle (not die)
              trapsToReset.add(trap.id);
            }
          }
        });

        const updatedUnits = prevUnits.map(unit => {
          let currentHp = unit.currentHp;
          if (trapDamageMap.has(unit.id)) currentHp -= trapDamageMap.get(unit.id)!;
          const anims = getAnimsForType(unit.type);
          const config = getUnitConfig(unit.type);
          if (unit.state === 'dead') return unit;

          if (currentHp <= 0) {
            return {
              ...unit,
              currentHp: 0,
              state: 'dead' as UnitState,
              animation: getAnimationForState('dead', unit.type, anims),
              targetId: undefined
            };
          }
          const unitWithHp = { ...unit, currentHp };

          if (unit.type === 'Trap') {
            // Trap that dealt damage returns to idle
            if (trapsToReset.has(unit.id)) {
              return { ...unitWithHp, state: 'idle' as UnitState, animation: getAnimationForState('idle', unit.type, anims), targetId: undefined };
            }
            // Trigger trap attack
            if (trapsToTrigger.has(unit.id)) {
              return {
                ...unitWithHp,
                state: 'attacking' as UnitState,
                targetId: trapsToTrigger.get(unit.id),
                lastAttackTime: currentTime,
                animation: getAnimationForState('attacking', unit.type, anims)
              };
            }
            // Keep attacking state
            if (unit.state === 'attacking') return unitWithHp;
            // Default idle
            return { ...unitWithHp, state: 'idle' as UnitState, animation: getAnimationForState('idle', unit.type, anims), targetId: undefined };
          }

          const enemies = prevUnits.filter(u => u.team !== unit.team && u.currentHp > 0 && u.state !== 'dead' && u.type !== 'Trap');
          if (enemies.length === 0) {
            if (unit.state !== 'idle') {
              return { ...unitWithHp, state: 'idle' as UnitState, animation: getAnimationForState('idle', unit.type, anims, unit.animation), targetId: undefined };
            }
            return unitWithHp;
          }

          let closestEnemy: GameUnit | null = null;
          let closestDist = Infinity;
          for (const enemy of enemies) {
            const dist = getDistance(unit.worldPosition, enemy.worldPosition);
            if (dist <= config.visionRange && dist < closestDist) {
              closestDist = dist;
              closestEnemy = enemy;
            }
          }

          if (!closestEnemy) {
            if (unit.state !== 'idle') {
              return { ...unitWithHp, state: 'idle' as UnitState, animation: getAnimationForState('idle', unit.type, anims, unit.animation), targetId: undefined };
            }
            return unitWithHp;
          }

          const dx = closestEnemy.worldPosition[0] - unit.worldPosition[0];
          const dz = closestEnemy.worldPosition[1] - unit.worldPosition[1];
          const rotationY = Math.atan2(dx, dz);

          if (closestDist <= config.attackRange) {
            const shouldDealDamage = !unit.lastAttackTime || (currentTime - unit.lastAttackTime >= config.attackCooldown);
            return {
              ...unitWithHp,
              state: 'attacking' as UnitState,
              animation: getAnimationForState('attacking', unit.type, anims),
              targetId: closestEnemy.id,
              rotationY,
              lastAttackTime: shouldDealDamage ? currentTime : unit.lastAttackTime
            };
          }

          const dirLength = Math.sqrt(dx * dx + dz * dz);
          const normDx = dx / dirLength;
          const normDz = dz / dirLength;
          const newX = unit.worldPosition[0] + normDx * config.moveSpeed;
          const newZ = unit.worldPosition[1] + normDz * config.moveSpeed;

          return {
            ...unitWithHp,
            worldPosition: [newX, newZ] as [number, number],
            state: 'running' as UnitState,
            animation: getAnimationForState('running', unit.type, anims),
            targetId: closestEnemy.id,
            rotationY
          };
        });
        return updatedUnits; // Traps are now permanent, don't filter them out
      });

      setProjectiles(prevProjs => {
        const currentUnits = unitsRef.current;
        return prevProjs.map(p => {
          const target = currentUnits.find(u => u.id === p.targetId);
          if (!target || target.currentHp <= 0) return null;

          const dx = target.worldPosition[0] - p.position[0];
          const dy = target.worldPosition[1] - p.position[1];
          const dist = Math.sqrt(dx * dx + dy * dy);

          if (dist < 0.5) {
            if (!processedProjectileIds.current.has(p.id)) {
              handleUnitHit(p.ownerId, p.targetId);
              processedProjectileIds.current.add(p.id);
            }
            return null;
          }
          const speed = p.speed || 0.25;
          const normX = dx / dist;
          const normY = dy / dist;
          return { ...p, position: [p.position[0] + normX * speed, p.position[1] + normY * speed] } as Projectile;
        }).filter((p): p is Projectile => p !== null);
      });
    }, 16);
    return () => clearInterval(gameLoop);
  }, [knightAnims, pekkaAnims, htoAnims, trapAnims, knightConfig, pekkaConfig, htoConfig, trapConfig, isFighting, winner, victoryDuration]);

  // Memoized handlers from here downwards
  const handleFireProjectile = useCallback((ownerId: string, targetId: string) => {
    // Look up owner using ref to avoid depending on 'units' which changes often
    const owner = unitsRef.current.find(u => u.id === ownerId);
    if (!owner) return;
    const config = getUnitConfig(owner.type); // config comes from outside scope control hooks

    // We can rely on external configs not changing every frame.
    // NOTE: This might technically be stale if config changes during game, but it's acceptable.

    setProjectiles(prev => [...prev, {
      id: Math.random().toString(36).substr(2, 9),
      ownerId,
      targetId,
      position: owner.worldPosition,
      damage: 0,
      speed: config.projectileSpeed || 0.25
    }]);
  }, []);

  const handleTileClickLogic = (x: number, z: number) => {
    const worldX = (x - BOARD_SIZE / 2 + 0.5) * TILE_SIZE;
    const worldZ = (z - BOARD_SIZE / 2 + 0.5) * TILE_SIZE;
    const currentUnits = unitsRef.current;

    if (spawnMode) {
      // Contract validation: Blue rows 0-3, Red rows 4-7
      // z is the row index (0-7)
      // Exception: Traps can be placed anywhere!
      const isTrap = spawnMode === 'Trap';
      const isValidZone = isTrap ? true : (activeTeam === 'Blue' ? z < 4 : z >= 4);
      if (!isValidZone) {
        console.warn(`Invalid spawn zone for ${activeTeam}. z=${z}. Blue: rows 0-3, Red: rows 4-7`);
        return;
      }
      if (currentUnits.some(u => getDistance(u.worldPosition, [worldX, worldZ]) < 0.5)) { console.warn("Occupied"); return; }

      const config = getUnitConfig(spawnMode);

      // Check trap limit (max 5)
      if (spawnMode === 'Trap') {
        const currentTraps = currentUnits.filter(u => u.type === 'Trap' && u.team === activeTeam);
        if (currentTraps.length >= 5) {
          console.warn("Maximum trap limit reached! You can only place 5 traps.");
          return;
        }
      }

      // Check if player has enough money
      if (money < config.price) {
        console.warn("Not enough money! Need:", config.price, "Have:", money);
        return;
      }

      let spawnAnimation: string | undefined = undefined;
      if (spawnMode === 'Knight') spawnAnimation = getRandomKnightIdle(knightAnims);
      else if (spawnMode === 'Trap') spawnAnimation = 'Static';
      else if (spawnMode === 'HtoZnaHto' || spawnMode === 'PEKKA') spawnAnimation = 'Idle';

      // Blue (rows 0-3) faces down toward Red (rotationY=0)
      // Red (rows 4-7) faces up toward Blue (rotationY=PI)
      const rotationY = activeTeam === 'Blue' ? 0 : Math.PI;

      setUnits(prev => [...prev, {
        id: Math.random().toString(36).substr(2, 9),
        type: spawnMode,
        team: activeTeam,
        worldPosition: [worldX, worldZ] as [number, number],
        animation: spawnAnimation,
        state: 'idle' as UnitState,
        rotationY,
        currentHp: config.hp
      }]);

      // Deduct money for the unit
      setMoney(prev => prev - config.price);

      setSpawnMode(null);
      setSelectedUnitId(null); // Deselect after spawn? or select the new one? Code selected new one.
      // I will simplify and just deselect to avoid ref complications
      return;
    }

    const clickedUnit = currentUnits.find(u => {
      const dx = Math.abs(u.worldPosition[0] - worldX);
      const dz = Math.abs(u.worldPosition[1] - worldZ);
      return dx < TILE_SIZE / 2 && dz < TILE_SIZE / 2;
    });

    if (clickedUnit) {
      setSelectedUnitId(clickedUnit.id);
      setSelectedTilePos(null);
    } else {
      if (selectedUnitId) {
        const unitToMove = currentUnits.find(u => u.id === selectedUnitId);
        if (unitToMove) {
          const halfBoard = BOARD_SIZE / 2;
          // Traps can be moved anywhere!
          const isTrap = unitToMove.type === 'Trap';
          const isValidZone = isTrap ? true : (unitToMove.team === 'Blue' ? z >= halfBoard : z < halfBoard);
          if (isValidZone) {
            setUnits(prev => prev.map(u => u.id === selectedUnitId ? { ...u, worldPosition: [worldX, worldZ] as [number, number] } : u));
          }
        }
        setSelectedTilePos(null);
      } else {
        setSelectedTilePos([x, z]);
      }
    }
  };

  const handleTileClick = useCallback((x: number, z: number) => {
    handleTileClickLogic(x, z);
  }, [spawnMode, activeTeam, selectedUnitId]); // Deps needed for logic

  // Right-click to delete unit directly
  const handleTileRightClick = useCallback((x: number, z: number) => {
    if (isFighting) return;

    const worldX = (x - BOARD_SIZE / 2 + 0.5) * TILE_SIZE;
    const worldZ = (z - BOARD_SIZE / 2 + 0.5) * TILE_SIZE;
    const currentUnits = unitsRef.current;

    const clickedUnit = currentUnits.find(u => {
      const dx = Math.abs(u.worldPosition[0] - worldX);
      const dz = Math.abs(u.worldPosition[1] - worldZ);
      return dx < TILE_SIZE / 2 && dz < TILE_SIZE / 2;
    });

    if (clickedUnit && clickedUnit.team === activeTeam) {
      // Refund and delete
      const config = getUnitConfig(clickedUnit.type);
      setMoney(prev => prev + config.price);
      setUnits(prev => prev.filter(u => u.id !== clickedUnit.id));
      setSelectedUnitId(null);
      console.log('[App] Right-click deleted unit:', clickedUnit.type, 'refunded:', config.price);
    }
  }, [isFighting, activeTeam]);

  return (
    <>
      {gameMode === 'lobby' && <Menu onStart={handleMenuStart} />}
      {gameMode === 'loading' && <LoaderUI />}

      {gameMode === 'game' && (
        <>
          <TopBar
            round={round}
            maxRounds={3}
            timer={Math.floor(gameTimer)}
            isFighting={isFighting}
            hostWins={gameState.hostWins || 0}
            guestWins={gameState.guestWins || 0}
            hostName={gameState.room?.host?.name}
            guestName={gameState.room?.guest?.name}
          />
          <Leva collapsed={false} hidden={isDebugHidden} />
          <div style={{ position: 'absolute', bottom: 50, left: 20, zIndex: 10, display: 'flex', flexDirection: 'column', gap: '20px', width: '280px', fontFamily: "'Segoe UI', Roboto, sans-serif" }}>
            <div style={{ display: 'flex', background: 'rgba(0, 0, 0, 0.6)', backdropFilter: 'blur(10px)', borderRadius: '12px', padding: '4px', border: '1px solid rgba(255, 255, 255, 0.1)', flexDirection: 'column', gap: '5px' }}>
              {/* Show team indicator (no switching in multiplayer) */}
              <div style={{ display: 'flex', gap: '4px' }}>
                <div style={{ flex: 1, padding: '10px', background: activeTeam === 'Blue' ? '#4a90d9' : 'transparent', color: 'white', border: 'none', borderRadius: '8px', fontWeight: 'bold', textAlign: 'center' }}>
                  {activeTeam === 'Blue' ? '⚔️ YOU (BLUE)' : 'BLUE'}
                </div>
                <div style={{ flex: 1, padding: '10px', background: activeTeam === 'Red' ? '#d94a4a' : 'transparent', color: 'white', border: 'none', borderRadius: '8px', fontWeight: 'bold', textAlign: 'center' }}>
                  {activeTeam === 'Red' ? '⚔️ YOU (RED)' : 'RED'}
                </div>
              </div>
              <div style={{ textAlign: 'center', color: '#ffd700', fontWeight: 'bold', padding: '5px', fontSize: '18px', borderTop: '1px solid rgba(255,255,255,0.1)' }}>
                💰 ${money}
              </div>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
              {(Object.keys(DEFAULTS) as UnitType[]).map(unitType => {
                const isSelected = spawnMode === unitType;
                return (
                  <div key={unitType} onClick={() => setSpawnMode(isSelected ? null : unitType)} style={{ display: 'flex', alignItems: 'center', padding: '10px 15px', background: isSelected ? (activeTeam === 'Blue' ? 'rgba(74, 144, 217, 0.9)' : 'rgba(217, 74, 74, 0.9)') : 'rgba(20, 20, 30, 0.85)', backdropFilter: 'blur(10px)', borderRadius: '30px', border: isSelected ? '2px solid white' : '1px solid rgba(255,255,255,0.1)', cursor: 'pointer', transition: 'all 0.2s ease', transform: isSelected ? 'scale(1.05)' : 'scale(1)', boxShadow: isSelected ? '0 4px 15px rgba(0,0,0,0.3)' : 'none' }}>
                    <div style={{ width: '40px', height: '40px', borderRadius: '50%', background: 'rgba(255,255,255,0.15)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '20px', marginRight: '15px' }}>{labels[unitType]}</div>
                    <div style={{ flex: 1, display: 'flex', flexDirection: 'column' }}><span style={{ color: 'white', fontWeight: 'bold', fontSize: '16px' }}>{displayNames[unitType]}</span></div>
                    <span style={{ color: '#ffd700', fontWeight: 'bold', fontSize: '16px' }}>{DEFAULTS[unitType].price} $</span>
                  </div>
                );
              })}
            </div>
          </div>
          <div style={{ position: 'absolute', bottom: 50, right: 50, zIndex: 10 }}>
            <button onClick={() => {
              if (isReady) {
                // Already submitted, waiting for opponent
                // Don't do anything, just wait
              } else if (!isFighting && countdown === null) {
                // READY button - submit placement to blockchain
                handleSubmitPlacement();
              } else if (isFighting) {
                setIsFighting(false); // Stop immediately if fighting
              }
            }}
              disabled={isReady && !isFighting}
              style={{
                padding: '20px 40px',
                fontSize: '24px',
                fontWeight: 'bold',
                textTransform: 'uppercase',
                letterSpacing: '2px',
                cursor: (isReady && !isFighting) ? 'not-allowed' : 'pointer',
                background: isFighting ? '#d94a4a' : (isReady ? '#22c55e' : (countdown !== null ? '#c5a059' : 'linear-gradient(135deg, #4a90d9 0%, #3a70b9 100%)')),
                color: 'white',
                border: '4px solid rgba(255,255,255,0.2)',
                borderRadius: '16px',
                boxShadow: '0 8px 32px rgba(0,0,0,0.4)',
                transition: 'all 0.2s',
                transform: isFighting ? 'scale(0.95)' : 'scale(1)',
                opacity: (isReady && !isFighting) ? 0.7 : 1
              }}
            >
              {isFighting ? '🛑 STOP' : isReady ? '⏳ WAITING...' : (countdown !== null ? `Starting in ${countdown}...` : (placement.isSubmitting ? '📤 SENDING...' : '⚔️ READY'))}
            </button>
          </div>

          {countdown !== null && countdown > 0 && (
            <div style={{ position: 'absolute', top: 0, left: 0, width: '100%', height: '100%', zIndex: 100, display: 'flex', alignItems: 'center', justifyContent: 'center', pointerEvents: 'none' }}>
              <h1 style={{ fontSize: '150px', color: 'white', fontWeight: '900', textShadow: '0 0 50px rgba(0,0,0,0.8)', animation: 'popIn 0.5s cubic-bezier(0.175, 0.885, 0.32, 1.275)' }}>{countdown}</h1>
            </div>
          )}
        </>
      )}

      {
        winner && (
          <div style={{ position: 'absolute', top: '50%', left: '50%', transform: 'translate(-50%, -50%)', zIndex: 20, textAlign: 'center', pointerEvents: 'none' }}>
            <h1 style={{ fontSize: '80px', fontWeight: '900', color: winner === 'Blue' ? '#4a90d9' : '#d94a4a', textShadow: '0 0 20px rgba(0,0,0,0.8), 0 0 50px currentColor', margin: 0, animation: 'popIn 0.5s cubic-bezier(0.175, 0.885, 0.32, 1.275)' }}>{winner.toUpperCase()} VICTORIOUS!</h1>
            <style>{`@keyframes popIn { 0% { transform: scale(0); opacity: 0; } 100% { transform: scale(1); opacity: 1; } }`}</style>
          </div>
        )
      }
      <Canvas shadows dpr={[1, 2]}>
        <Suspense fallback={null}>
          <PerspectiveCamera makeDefault position={gameMode === 'lobby' ? [20, 16, 20] : [16, 8, 0]} fov={50} />
          <OrbitControls
            minPolarAngle={0}
            maxPolarAngle={Math.PI / 2.1}
            maxDistance={50}
            minDistance={5}
            enableZoom={gameMode === 'game'}
            enablePan={gameMode === 'game'}
            enableRotate={gameMode === 'game'}
            target={gameMode === 'lobby' ? [-6, 0, 6] : [0, 0, 0]}
          />
          <Lighting />
          <Rotator enabled={gameMode === 'lobby'}>
            {gameMode === 'loading' && <Preloader onFinished={() => setGameMode('game')} />}
            <group position={[0, 0, 0]}>              <Chessboard onTileClick={handleTileClick} onTileRightClick={handleTileRightClick} selectedTile={selectedTilePos} isSpawnMode={spawnMode !== null} />
              {!isFighting && gameMode === 'game' && (
                <mesh position={[0, 0.35, 0]}>
                  <boxGeometry args={[BOARD_SIZE * TILE_SIZE, 0.2, 0.25]} />
                  <meshStandardMaterial color="#ffaa00" roughness={0.3} metalness={0.1} />
                </mesh>
              )}
              {units.map(unit => {
                const config = getUnitConfig(unit.type);
                const unitRotationY = unit.rotationY ?? (unit.team === 'Blue' ? Math.PI : 0);
                const animationToUse = (config.animation && config.animation !== 'Auto') ? config.animation : (unit.animation || 'None');

                // Lift units to top of tiles (0.4) + padding
                const unitY = 0.42;
                const position3D: [number, number, number] = [unit.worldPosition[0], unitY, unit.worldPosition[1]];
                const targetUnit = units.find(u => u.id === unit.targetId);
                const targetPos3D: [number, number, number] | undefined = targetUnit ? [targetUnit.worldPosition[0], unitY, targetUnit.worldPosition[1]] : undefined;

                return (
                  <group key={unit.id} onClick={(e) => { e.stopPropagation(); setSelectedUnitId(unit.id); }}>
                    <Unit url={config.url} scale={config.scale} position={position3D} offsetX={config.offsetX} offsetY={(config as any).offsetY} offsetZ={config.offsetZ} animationName={animationToUse} rotation={[0, unitRotationY, 0]} maxHp={config.hp} currentHp={unit.currentHp} hpYOffset={config.hpYOffset} damage={config.damage} targetPosition={targetPos3D} onHit={() => { if (unit.targetId) handleUnitHit(unit.id, unit.targetId); }} isRanged={config.isRanged} onFireProjectile={() => { if (unit.targetId) handleFireProjectile(unit.id, unit.targetId); }} hideHpBar={unit.type === 'Trap'} onDeathComplete={() => { setUnits(prev => prev.filter(u => u.id !== unit.id)); }} />
                    <mesh position={position3D} position-y={unitY + 0.02} rotation={[-Math.PI / 2, 0, 0]}>
                      <ringGeometry args={[0.7, 0.9, 32]} />
                      <meshBasicMaterial color={unit.team === 'Blue' ? '#0077ff' : '#ff3333'} side={2} transparent opacity={0.8} />
                    </mesh>
                  </group>
                );
              })}
              {projectiles.map(p => <Fireball key={p.id} position={[p.position[0], 1.0, p.position[1]]} scale={p.scale || 0.25} color={p.color} exploded={p.exploded} opacity={p.exploded ? 0.5 : 1} />)}
            </group>
          </Rotator>
        </Suspense>
      </Canvas>

      {/* Victory/Defeat Screen */}
      {showVictoryScreen && victoryData && (
        <VictoryScreen
          isVictory={victoryData.isVictory}
          hostWins={victoryData.hostWins}
          guestWins={victoryData.guestWins}
          playerName={victoryData.playerName}
          opponentName={victoryData.opponentName}
          isHost={victoryData.isHost}
          onReturnToLobby={() => {
            setShowVictoryScreen(false);
            setVictoryData(null);
            setGameMode('lobby');
            setUnits([]);
            setProjectiles([]);
            setIsReady(false);
            setHasSubmittedPlacement(false);
            setHasAddedEnemyUnits(false);
          }}
        />
      )}
    </>
  );
}

export default App;
