import React from 'react';
import { usePlacement } from '../linera';

interface VictoryScreenProps {
    isVictory: boolean;
    hostWins: number;
    guestWins: number;
    playerName: string;
    opponentName: string;
    isHost: boolean;
    onReturnToLobby: () => void;
}

export function VictoryScreen({
    isVictory,
    hostWins,
    guestWins,
    playerName,
    opponentName,
    isHost,
    onReturnToLobby
}: VictoryScreenProps) {
    const { reset } = usePlacement();
    const [isResetting, setIsResetting] = React.useState(false);

    const myWins = isHost ? hostWins : guestWins;
    const enemyWins = isHost ? guestWins : hostWins;

    const handleReturnToLobby = async () => {
        setIsResetting(true);
        // Use reset() to fully clear game state on blockchain
        await reset();
        setIsResetting(false);
        onReturnToLobby();
    };

    const renderStars = (count: number, max: number = 3, filled: boolean = true) => {
        return Array.from({ length: max }, (_, i) => (
            <span
                key={i}
                style={{
                    fontSize: '2rem',
                    color: i < count ? (filled ? '#fbbf24' : '#4ade80') : '#333',
                    textShadow: i < count ? '0 0 10px rgba(251, 191, 36, 0.5)' : 'none'
                }}
            >
                ★
            </span>
        ));
    };

    return (
        <div style={{
            position: 'fixed',
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
            background: 'rgba(0, 0, 0, 0.85)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 11000,
            backdropFilter: 'blur(10px)'
        }}>
            <div style={{
                background: isVictory
                    ? 'linear-gradient(135deg, rgba(34, 197, 94, 0.2), rgba(16, 185, 129, 0.1))'
                    : 'linear-gradient(135deg, rgba(239, 68, 68, 0.2), rgba(220, 38, 38, 0.1))',
                border: `2px solid ${isVictory ? 'rgba(34, 197, 94, 0.5)' : 'rgba(239, 68, 68, 0.5)'}`,
                borderRadius: '20px',
                padding: '40px 60px',
                textAlign: 'center',
                color: 'white',
                fontFamily: "'Segoe UI', Roboto, sans-serif",
                minWidth: '400px'
            }}>
                {/* Title */}
                <h1 style={{
                    fontSize: '3rem',
                    margin: 0,
                    marginBottom: '10px',
                    color: isVictory ? '#4ade80' : '#f87171',
                    textShadow: isVictory
                        ? '0 0 20px rgba(74, 222, 128, 0.5)'
                        : '0 0 20px rgba(248, 113, 113, 0.5)'
                }}>
                    {isVictory ? '🏆 VICTORY! 🏆' : '💀 DEFEAT 💀'}
                </h1>

                <p style={{ fontSize: '1.1rem', opacity: 0.8, marginBottom: '30px' }}>
                    {isVictory ? 'Congratulations! You won the match!' : 'Better luck next time!'}
                </p>

                {/* Score Board */}
                <div style={{
                    display: 'flex',
                    justifyContent: 'space-around',
                    alignItems: 'center',
                    marginBottom: '30px',
                    gap: '30px'
                }}>
                    {/* Player */}
                    <div style={{ textAlign: 'center' }}>
                        <div style={{
                            fontSize: '1rem',
                            color: '#4ade80',
                            marginBottom: '8px',
                            fontWeight: 'bold'
                        }}>
                            {playerName || 'You'}
                        </div>
                        <div style={{ marginBottom: '5px' }}>
                            {renderStars(myWins, 3, true)}
                        </div>
                        <div style={{
                            fontSize: '2.5rem',
                            fontWeight: 'bold',
                            color: '#4ade80'
                        }}>
                            {myWins}
                        </div>
                    </div>

                    {/* VS */}
                    <div style={{
                        fontSize: '1.5rem',
                        opacity: 0.5,
                        fontWeight: 'bold'
                    }}>
                        VS
                    </div>

                    {/* Opponent */}
                    <div style={{ textAlign: 'center' }}>
                        <div style={{
                            fontSize: '1rem',
                            color: '#f87171',
                            marginBottom: '8px',
                            fontWeight: 'bold'
                        }}>
                            {opponentName || 'Opponent'}
                        </div>
                        <div style={{ marginBottom: '5px' }}>
                            {renderStars(enemyWins, 3, false)}
                        </div>
                        <div style={{
                            fontSize: '2.5rem',
                            fontWeight: 'bold',
                            color: '#f87171'
                        }}>
                            {enemyWins}
                        </div>
                    </div>
                </div>

                {/* Round Summary */}
                <div style={{
                    background: 'rgba(255, 255, 255, 0.05)',
                    borderRadius: '10px',
                    padding: '15px',
                    marginBottom: '25px'
                }}>
                    <div style={{ fontSize: '0.9rem', opacity: 0.7 }}>Match Result</div>
                    <div style={{ fontSize: '1.2rem', fontWeight: 'bold' }}>
                        {myWins} - {enemyWins}
                    </div>
                </div>

                {/* Return Button */}
                <button
                    onClick={handleReturnToLobby}
                    disabled={isResetting}
                    style={{
                        padding: '15px 40px',
                        fontSize: '1.1rem',
                        background: 'linear-gradient(135deg, #3b82f6, #2563eb)',
                        border: 'none',
                        borderRadius: '10px',
                        color: 'white',
                        cursor: isResetting ? 'not-allowed' : 'pointer',
                        fontWeight: 'bold',
                        opacity: isResetting ? 0.6 : 1,
                        transition: 'all 0.2s ease',
                        boxShadow: '0 4px 15px rgba(59, 130, 246, 0.3)'
                    }}
                >
                    {isResetting ? 'Returning...' : '🏠 Return to Lobby'}
                </button>
            </div>
        </div>
    );
}
