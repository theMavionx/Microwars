import { useState, useEffect, useRef } from 'react';
import { useLinera, useLobby, useGameState } from '../linera';
import type { Room } from '../linera/types';

interface MenuProps {
    onStart: (room: Room) => void;
}

export function Menu({ onStart }: MenuProps) {
    const [activeTab, setActiveTab] = useState<'play' | 'settings'>('play');
    const [playerName, setPlayerName] = useState(() => {
        try {
            return localStorage.getItem('microwars_nickname') || '';
        } catch { return ''; }
    });
    const [hostChainId, setHostChainId] = useState('');

    // Audio state
    const audioRef = useRef<HTMLAudioElement | null>(null);
    const [volume, setVolume] = useState(() => {
        const saved = localStorage.getItem('gameVolume');
        return saved ? parseFloat(saved) : 0.5;
    });
    const [audioReady, setAudioReady] = useState(false);
    const [showAudioPrompt, setShowAudioPrompt] = useState(() => {
        return !localStorage.getItem('audioEnabled');
    });

    // Linera hooks
    const linera = useLinera();
    const lobby = useLobby();
    const gameState = useGameState(linera.isInitialized);

    // Auto-connect to Linera on mount
    useEffect(() => {
        if (!linera.isInitialized && !linera.isConnecting && !linera.error) {
            linera.connect();
        }
    }, [linera.isInitialized, linera.isConnecting, linera.error, linera.connect]);

    // Save player name to localStorage
    useEffect(() => {
        if (playerName) {
            try {
                localStorage.setItem('microwars_nickname', playerName);
            } catch { /* ignore */ }
        }
    }, [playerName]);

    // Check for game state transitions
    useEffect(() => {
        if (gameState.room) {
            const state = gameState.room.state;
            const hasGuest = gameState.room.guest !== null;

            // If in setup or battle phase, start the game
            // Stay in lobby for: SEARCHING, WAITING_FOR_PLAYER, GAME_ENDED
            if (state !== 'SEARCHING' && state !== 'WAITING_FOR_PLAYER' && state !== 'GAME_ENDED') {
                onStart(gameState.room);
            } else if (state === 'WAITING_FOR_PLAYER' && hasGuest) {
                // Host workaround: guest joined but host state not updated yet
                // Start the game for host too
                console.log('[Menu] Guest joined, starting game for host');
                onStart(gameState.room);
            }
        }
    }, [gameState.room, onStart]);

    // Audio setup
    useEffect(() => {
        audioRef.current = new Audio('/Menu.mp3');
        audioRef.current.loop = true;
        audioRef.current.volume = volume;

        if (!showAudioPrompt) {
            audioRef.current.play().then(() => {
                setAudioReady(true);
            }).catch(() => {
                setShowAudioPrompt(true);
            });
        }

        return () => {
            if (audioRef.current) {
                audioRef.current.pause();
                audioRef.current = null;
            }
        };
    }, []);

    useEffect(() => {
        if (audioRef.current) {
            audioRef.current.volume = volume;
        }
        localStorage.setItem('gameVolume', volume.toString());
    }, [volume]);

    const enableAudio = () => {
        if (audioRef.current) {
            audioRef.current.play().then(() => {
                setAudioReady(true);
                setShowAudioPrompt(false);
                localStorage.setItem('audioEnabled', 'true');
            }).catch(error => {
                console.log('Failed to play audio:', error);
            });
        }
    };

    const handleVolumeChange = (e: React.ChangeEvent<HTMLInputElement>) => {
        const newVolume = parseFloat(e.target.value);
        setVolume(newVolume);

        if (!audioReady && audioRef.current) {
            audioRef.current.play().then(() => {
                setAudioReady(true);
                setShowAudioPrompt(false);
                localStorage.setItem('audioEnabled', 'true');
            }).catch(() => { });
        }
    };

    const handleCreateLobby = async () => {
        const name = playerName.trim() || 'Host';
        const success = await lobby.createLobby(name);
        if (success) {
            console.log('[Menu] Lobby created');
        }
    };

    const handleJoinLobby = async () => {
        if (!hostChainId.trim()) {
            return;
        }
        const name = playerName.trim() || 'Guest';
        const success = await lobby.joinLobby(hostChainId.trim(), name);
        if (success) {
            console.log('[Menu] Joining lobby:', hostChainId);
        }
    };

    const handleMatchmaking = async () => {
        const name = playerName.trim() || 'Player';
        const success = await lobby.searchPlayer(name);
        if (success) {
            console.log('[Menu] Searching for opponent...');
        }
    };

    const copyChainId = () => {
        if (linera.chainId) {
            navigator.clipboard.writeText(linera.chainId).then(() => {
                // Could show a toast notification
            });
        }
    };

    const formatChainId = (id: string) => {
        if (id.length > 20) {
            return `${id.slice(0, 8)}...${id.slice(-6)}`;
        }
        return id;
    };

    const isWaiting = gameState.room?.state === 'WAITING_FOR_PLAYER';
    const isSearchingForMatch = gameState.room?.state === 'SEARCHING';
    const isInLobby = gameState.room !== null && !isSearchingForMatch;
    const hasGuest = gameState.room?.guest !== null;

    const renderSearchingStatus = () => {
        if (!isSearchingForMatch) return null;

        return (
            <div style={{
                background: 'rgba(255, 170, 0, 0.15)',
                border: '1px solid rgba(255, 170, 0, 0.3)',
                borderRadius: '8px',
                padding: '20px',
                marginBottom: '20px',
                textAlign: 'center'
            }}>
                <div style={{ fontSize: '1.2rem', marginBottom: '10px' }}>⏳ SEARCHING FOR OPPONENT...</div>
                <div style={{ fontSize: '0.9rem', marginBottom: '10px', color: '#4ade80' }}>
                    Player: {gameState.room?.host.name || 'You'}
                </div>
                <div style={{ fontSize: '0.85rem', opacity: 0.7, marginBottom: '15px' }}>
                    Please wait while we find a match for you
                </div>
                <div className="loading-dots" style={{ display: 'flex', justifyContent: 'center', gap: '5px', marginBottom: '15px' }}>
                    <span style={{ animation: 'pulse 1s infinite 0s' }}>●</span>
                    <span style={{ animation: 'pulse 1s infinite 0.2s' }}>●</span>
                    <span style={{ animation: 'pulse 1s infinite 0.4s' }}>●</span>
                </div>
                <button
                    onClick={() => lobby.leaveLobby()}
                    style={{
                        padding: '8px 20px',
                        background: 'rgba(239, 68, 68, 0.2)',
                        border: '1px solid rgba(239, 68, 68, 0.5)',
                        borderRadius: '6px',
                        color: '#f87171',
                        cursor: 'pointer',
                        fontSize: '0.9rem'
                    }}
                >
                    ✕ Cancel Search
                </button>
            </div>
        );
    };

    const renderConnectionStatus = () => {
        if (linera.isConnecting) {
            return <span className="value" style={{ color: '#ffaa00' }}>CONNECTING...</span>;
        }
        if (linera.isInitialized) {
            return <span className="value" style={{ color: '#4ade80' }}>CONNECTED</span>;
        }
        if (linera.error) {
            return <span className="value" style={{ color: '#f87171' }}>ERROR</span>;
        }
        return <span className="value" style={{ color: '#888' }}>OFFLINE</span>;
    };

    const renderLobbyStatus = () => {
        if (!isInLobby) return null;

        const room = gameState.room!;
        return (
            <div style={{
                background: 'rgba(74, 144, 217, 0.15)',
                border: '1px solid rgba(74, 144, 217, 0.3)',
                borderRadius: '8px',
                padding: '15px',
                marginBottom: '20px'
            }}>
                <div style={{ fontSize: '0.9rem', opacity: 0.8, marginBottom: '10px' }}>
                    LOBBY STATUS
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '8px' }}>
                    <span>Host:</span>
                    <span style={{ fontWeight: 'bold' }}>{room.host.name}</span>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '8px' }}>
                    <span>Guest:</span>
                    <span style={{ fontWeight: 'bold', color: hasGuest ? '#4ade80' : '#888' }}>
                        {hasGuest ? room.guest?.name : 'Waiting...'}
                    </span>
                </div>
                {isWaiting && (
                    <div style={{
                        marginTop: '12px',
                        padding: '10px',
                        background: 'rgba(0,0,0,0.2)',
                        borderRadius: '6px',
                        fontSize: '0.85rem'
                    }}>
                        <div style={{ marginBottom: '5px', opacity: 0.7 }}>Share your Chain ID:</div>
                        <div style={{
                            display: 'flex',
                            alignItems: 'center',
                            gap: '10px',
                            background: 'rgba(0,0,0,0.3)',
                            padding: '8px',
                            borderRadius: '4px',
                            fontFamily: 'monospace',
                            fontSize: '0.8rem'
                        }}>
                            <span style={{ flex: 1, overflow: 'hidden', textOverflow: 'ellipsis' }}>
                                {linera.chainId}
                            </span>
                            <button
                                onClick={copyChainId}
                                style={{
                                    padding: '4px 10px',
                                    background: '#4a90d9',
                                    border: 'none',
                                    borderRadius: '4px',
                                    color: 'white',
                                    cursor: 'pointer',
                                    fontSize: '0.75rem',
                                    fontWeight: 'bold'
                                }}
                            >
                                COPY
                            </button>
                        </div>
                    </div>
                )}
                <button
                    onClick={lobby.leaveLobby}
                    style={{
                        marginTop: '12px',
                        padding: '8px 16px',
                        background: 'rgba(248, 113, 113, 0.2)',
                        border: '1px solid rgba(248, 113, 113, 0.3)',
                        borderRadius: '6px',
                        color: '#f87171',
                        cursor: 'pointer',
                        fontSize: '0.85rem',
                        width: '100%'
                    }}
                >
                    LEAVE LOBBY
                </button>
            </div>
        );
    };

    return (
        <>
            {/* Audio Enable Prompt */}
            {showAudioPrompt && (
                <div className="audio-prompt-overlay">
                    <div className="audio-prompt-box">
                        <div className="audio-prompt-icon">🔊</div>
                        <h2>Enable Sound</h2>
                        <p>Click the button below to enable game audio</p>
                        <button className="audio-prompt-button" onClick={enableAudio}>
                            ENABLE SOUND
                        </button>
                    </div>
                </div>
            )}

            <div className="menu-overlay">
                <div className="menu-content">

                    {/* Header Section */}
                    <div className="menu-header">
                        <h1 className="game-title">MICROWARS</h1>
                        <div className="menu-meta">
                            <div className="meta-row">
                                <span className="label">STATUS:</span>
                                {renderConnectionStatus()}
                            </div>
                            {linera.isInitialized && (
                                <div className="meta-row">
                                    <span className="label">CHAIN:</span>
                                    <span
                                        className="value"
                                        title={linera.chainId || ''}
                                        style={{ cursor: 'pointer' }}
                                        onClick={copyChainId}
                                    >
                                        {formatChainId(linera.chainId || '')}
                                    </span>
                                </div>
                            )}
                        </div>
                    </div>

                    {/* Error Display */}
                    {(linera.error || lobby.error) && (
                        <div style={{
                            background: 'rgba(248, 113, 113, 0.15)',
                            border: '1px solid rgba(248, 113, 113, 0.3)',
                            borderRadius: '8px',
                            padding: '12px',
                            marginBottom: '20px',
                            color: '#f87171',
                            fontSize: '0.9rem'
                        }}>
                            {linera.error || lobby.error}
                        </div>
                    )}

                    {/* Searching for Match Status */}
                    {renderSearchingStatus()}

                    {/* Tab Navigation */}
                    <div className="menu-tabs">
                        <button
                            className={`tab-button ${activeTab === 'play' ? 'active' : ''}`}
                            onClick={() => setActiveTab('play')}
                        >
                            PLAY
                        </button>
                        <button
                            className={`tab-button ${activeTab === 'settings' ? 'active' : ''}`}
                            onClick={() => setActiveTab('settings')}
                        >
                            SETTINGS
                        </button>
                    </div>

                    {/* Tab Content */}
                    {activeTab === 'play' && (
                        <>
                            {/* Connecting to Linera - Auto */}
                            {!linera.isInitialized && (
                                <div className="menu-actions">
                                    <div className="action-box active-box" style={{ textAlign: 'center' }}>
                                        <h2>CONNECTING TO LINERA</h2>
                                        <p>Please wait while we connect to the blockchain...</p>
                                        <div className="loading-dots" style={{ display: 'flex', justifyContent: 'center', gap: '5px', marginTop: '15px' }}>
                                            <span style={{ animation: 'pulse 1s infinite 0s', fontSize: '1.5rem', color: '#4ade80' }}>●</span>
                                            <span style={{ animation: 'pulse 1s infinite 0.2s', fontSize: '1.5rem', color: '#4ade80' }}>●</span>
                                            <span style={{ animation: 'pulse 1s infinite 0.4s', fontSize: '1.5rem', color: '#4ade80' }}>●</span>
                                        </div>
                                    </div>
                                </div>
                            )}

                            {/* Connected - Show Lobby UI */}
                            {linera.isInitialized && (
                                <>
                                    {/* Player Name Input */}
                                    <div style={{ marginBottom: '20px' }}>
                                        <label style={{
                                            display: 'block',
                                            marginBottom: '8px',
                                            fontSize: '0.9rem',
                                            color: '#88ccff',
                                            fontWeight: 600
                                        }}>
                                            NICKNAME
                                        </label>
                                        <input
                                            type="text"
                                            value={playerName}
                                            onChange={(e) => setPlayerName(e.target.value)}
                                            placeholder="Enter your name"
                                            style={{
                                                width: '100%',
                                                padding: '12px',
                                                background: 'rgba(255,255,255,0.05)',
                                                border: '1px solid rgba(255,255,255,0.15)',
                                                borderRadius: '8px',
                                                color: 'white',
                                                fontSize: '1rem',
                                                boxSizing: 'border-box'
                                            }}
                                        />
                                    </div>

                                    {/* Lobby Status */}
                                    {renderLobbyStatus()}

                                    {/* Actions when not in lobby */}
                                    {!isInLobby && (
                                        <div className="menu-actions">
                                            {/* Create Room */}
                                            <div className="action-box">
                                                <h2>CUSTOM GAME</h2>
                                                <p>Create a private lobby for you and a friend.</p>
                                                <button
                                                    className={`btn-primary ${lobby.isCreating ? 'disabled' : 'glow-effect'}`}
                                                    onClick={handleCreateLobby}
                                                    disabled={lobby.isCreating}
                                                >
                                                    {lobby.isCreating ? 'CREATING...' : 'CREATE'}
                                                </button>
                                            </div>

                                            {/* Matchmaking */}
                                            <div className="action-box active-box">
                                                <h2>QUICK BATTLE</h2>
                                                <p>Find a worthy opponent and fight for glory.</p>
                                                <button
                                                    className={`btn-primary ${lobby.isSearching ? 'disabled' : 'glow-effect'}`}
                                                    onClick={handleMatchmaking}
                                                    disabled={lobby.isSearching}
                                                >
                                                    {lobby.isSearching ? 'SEARCHING...' : 'FIND MATCH'}
                                                </button>
                                            </div>

                                            {/* Join Room */}
                                            <div className="action-box">
                                                <h2>JOIN GAME</h2>
                                                <p>Enter a host's Chain ID to join their lobby.</p>
                                                <div style={{ display: 'flex', gap: '10px', marginTop: '10px' }}>
                                                    <input
                                                        type="text"
                                                        value={hostChainId}
                                                        onChange={(e) => setHostChainId(e.target.value)}
                                                        placeholder="Host Chain ID"
                                                        style={{
                                                            flex: 1,
                                                            padding: '10px',
                                                            background: 'rgba(255,255,255,0.05)',
                                                            border: '1px solid rgba(255,255,255,0.15)',
                                                            borderRadius: '6px',
                                                            color: 'white',
                                                            fontSize: '0.9rem'
                                                        }}
                                                    />
                                                    <button
                                                        className={`btn-primary ${lobby.isJoining ? 'disabled' : 'glow-effect'}`}
                                                        onClick={handleJoinLobby}
                                                        disabled={lobby.isJoining || !hostChainId.trim()}
                                                        style={{ padding: '10px 20px' }}
                                                    >
                                                        {lobby.isJoining ? '...' : 'JOIN'}
                                                    </button>
                                                </div>
                                            </div>
                                        </div>
                                    )}
                                </>
                            )}
                        </>
                    )}

                    {activeTab === 'settings' && (
                        <div className="settings-content">
                            <div className="setting-item">
                                <div className="setting-header">
                                    <label htmlFor="volume-slider">Music Volume</label>
                                    <span className="setting-value">{Math.round(volume * 100)}%</span>
                                </div>
                                <input
                                    id="volume-slider"
                                    type="range"
                                    min="0"
                                    max="1"
                                    step="0.01"
                                    value={volume}
                                    onChange={handleVolumeChange}
                                    className="volume-slider"
                                />
                            </div>
                            {!audioReady && (
                                <div className="audio-hint">
                                    💡 Move the volume slider to enable audio
                                </div>
                            )}
                        </div>
                    )}

                    <div className="menu-footer">
                        <p>VERSION 0.5.0 ALPHA</p>
                        <p>© 2026 MICROWARS STUDIOS</p>
                    </div>
                </div>
            </div>
        </>
    );
}
