import './TopBar.css';

interface TopBarProps {
    round: number;
    maxRounds: number;
    timer: number;
    isFighting: boolean;
    hostWins?: number;
    guestWins?: number;
    hostName?: string;
    guestName?: string;
}

export function TopBar({ round, maxRounds, timer, isFighting, hostWins = 0, guestWins = 0, hostName, guestName }: TopBarProps) {
    const formatTime = (seconds: number) => {
        const mins = Math.floor(seconds / 60);
        const secs = seconds % 60;
        return `${mins}:${secs.toString().padStart(2, '0')}`;
    };

    const renderStars = (wins: number) => {
        return Array.from({ length: 3 }, (_, i) => (
            <span key={i} style={{
                color: i < wins ? '#fbbf24' : 'rgba(255,255,255,0.3)',
                fontSize: '1.2rem',
                textShadow: i < wins ? '0 0 8px rgba(251, 191, 36, 0.6)' : 'none'
            }}>★</span>
        ));
    };

    return (
        <div className="top-hud-container">
            <div className="team-bar blue-team">
                <span className="team-name" style={{ color: '#4a90d9', textShadow: '0 0 10px rgba(74, 144, 217, 0.5)' }}>
                    {hostName || 'BLUE TEAM'}
                </span>
                <span style={{ marginLeft: '10px', display: 'flex', gap: '3px' }}>{renderStars(hostWins)}</span>
            </div>

            <div className="center-panel">
                <div className="timer-box">
                    <span className="timer-label">TIME</span>
                    <span className="timer-value">{isFighting ? formatTime(timer) : "∞"}</span>
                </div>
                <div className="round-pill">
                    Round {round} / {maxRounds}
                </div>
            </div>

            <div className="team-bar red-team">
                <span style={{ marginRight: '10px', display: 'flex', gap: '3px' }}>{renderStars(guestWins)}</span>
                <span className="team-name" style={{ color: '#d94a4a', textShadow: '0 0 10px rgba(217, 74, 74, 0.5)' }}>
                    {guestName || 'RED TEAM'}
                </span>
            </div>
        </div>
    );
}
