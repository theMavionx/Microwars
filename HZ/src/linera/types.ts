// TypeScript types matching smart contract data structures
// NOTE: GraphQL enums are returned as UPPER_SNAKE_CASE by async_graphql

export type UnitType = 'KNIGHT' | 'TRAP' | 'MAGE' | 'PEKA';

export type PlayerColor = 'BLUE' | 'RED';

export type GameState =
    | 'SEARCHING'
    | 'WAITING_FOR_PLAYER'
    | 'ROUND1_SETUP'
    | 'ROUND1_BATTLE'
    | 'ROUND2_SETUP'
    | 'ROUND2_BATTLE'
    | 'ROUND3_SETUP'
    | 'ROUND3_BATTLE'
    | 'GAME_ENDED';

export interface Player {
    chainId: string;
    name: string;
    color: PlayerColor;
    ready: boolean;
}

export interface Room {
    host: Player;
    guest: Player | null;
    state: GameState;
    winner: string | null;
}

export interface Unit {
    unitType: UnitType;
    id: number;
    row: number;
    col: number;
}

export interface UnitPlacement {
    unitType: UnitType;
    row: number;
    col: number;
}

// GraphQL response types
export interface RoomQueryResponse {
    room: Room | null;
}

export interface MyUnitsQueryResponse {
    myUnits: Unit[];
}

export interface EnemyUnitsQueryResponse {
    enemyUnits: Unit[];
}

export interface CoinsQueryResponse {
    coins: number;
}

export interface RoundQueryResponse {
    round: number;
}

export interface MyColorQueryResponse {
    myColor: PlayerColor | null;
}

export interface GameStateQueryResponse {
    room: Room | null;
    myUnits: Unit[];
    coins: number;
    round: number;
    myColor: PlayerColor | null;
    hostWins: number;
    guestWins: number;
}

// Linera client state
export interface LineraState {
    isInitialized: boolean;
    isConnecting: boolean;
    chainId: string | null;
    error: string | null;
}
