/**
 * React Hooks for Linera Integration
 * Provides easy-to-use hooks for connecting to blockchain and managing game state
 */

import { useState, useEffect, useCallback, useRef } from 'react';
import {
    initLinera,
    gql,
    isInitialized,
    onNotification,
    escapeGqlString
} from './client';
import type {
    Room,
    Unit,
    PlayerColor,
    UnitPlacement,
    LineraState,
    GameStateQueryResponse
} from './types';
import { LINERA_MATCHMAKER_CHAIN_ID } from '../env';

/**
 * Hook for Linera client initialization
 */
export function useLinera() {
    const [state, setState] = useState<LineraState>({
        isInitialized: false,
        isConnecting: false,
        chainId: null,
        error: null,
    });

    const connect = useCallback(async () => {
        if (state.isInitialized || state.isConnecting) return;

        setState(prev => ({ ...prev, isConnecting: true, error: null }));

        const result = await initLinera();

        if (result.success) {
            setState({
                isInitialized: true,
                isConnecting: false,
                chainId: result.chainId,
                error: null,
            });
        } else {
            setState({
                isInitialized: false,
                isConnecting: false,
                chainId: null,
                error: result.error || 'Failed to connect',
            });
        }
    }, [state.isInitialized, state.isConnecting]);

    return { ...state, connect };
}

/**
 * Hook for game state management
 * Polls/subscribes to game state and provides mutation functions
 */
export function useGameState(enabled: boolean = true) {
    const [room, setRoom] = useState<Room | null>(null);
    const [myUnits, setMyUnits] = useState<Unit[]>([]);
    const [enemyUnits, setEnemyUnits] = useState<Unit[]>([]);
    const [round, setRound] = useState<number>(1);
    const [myColor, setMyColor] = useState<PlayerColor | null>(null);
    const [hostWins, setHostWins] = useState<number>(0);
    const [guestWins, setGuestWins] = useState<number>(0);
    const [error, setError] = useState<string | null>(null);

    const pollIntervalRef = useRef<number | null>(null);
    const unsubscribeRef = useRef<(() => void) | null>(null);

    // Fetch game state
    const fetchGameState = useCallback(async () => {
        if (!isInitialized()) return;

        try {
            const data = await gql<GameStateQueryResponse & { enemyUnits: Unit[] }>(`
        query {
          room {
            host { chainId name color ready }
            guest { chainId name color ready }
            state
            winner
          }
          myUnits { unitType id row col }
          enemyUnits { unitType id row col }
          round
          myColor
          hostWins
          guestWins
        }
      `);

            setRoom(data.room);
            setMyUnits(data.myUnits || []);
            setEnemyUnits(data.enemyUnits || []); // Also update enemy units from main query
            // Coins are managed locally on frontend based on round
            setRound(data.round);
            setMyColor(data.myColor);
            setHostWins(data.hostWins || 0);
            setGuestWins(data.guestWins || 0);
            setError(null);

            console.log('[useGameState] Query result:', {
                room: data.room?.state,
                host: data.room?.host?.name,
                guest: data.room?.guest?.name,
                myColor: data.myColor,
                round: data.round,
                myUnitsCount: data.myUnits?.length || 0,
                enemyUnitsCount: data.enemyUnits?.length || 0,
                hostWins: data.hostWins,
                guestWins: data.guestWins
            });
        } catch (e) {
            console.error('[useGameState] Fetch error:', e);
            setError(e instanceof Error ? e.message : 'Failed to fetch game state');
        }
    }, []);

    // Fetch enemy units (only during battle)
    const fetchEnemyUnits = useCallback(async () => {
        if (!isInitialized()) return;

        try {
            const data = await gql<{ enemyUnits: Unit[] }>(`
        query { enemyUnits { unitType id row col } }
      `);
            setEnemyUnits(data.enemyUnits || []);
            if (data.enemyUnits?.length > 0) {
                console.log('[useGameState] Enemy units:', data.enemyUnits);
            }
        } catch (e) {
            console.error('[useGameState] Fetch enemy units error:', e);
        }
    }, []);

    // Setup polling/notifications when enabled
    useEffect(() => {
        if (!enabled || !isInitialized()) return;

        // Initial fetch
        fetchGameState();

        // Try to use notifications, fall back to polling
        const unsub = onNotification(() => {
            fetchGameState();
        });

        if (unsub) {
            unsubscribeRef.current = unsub;
        } else {
            // Fallback to polling every 1 second
            pollIntervalRef.current = window.setInterval(fetchGameState, 1000);
        }

        return () => {
            if (unsubscribeRef.current) {
                unsubscribeRef.current();
                unsubscribeRef.current = null;
            }
            if (pollIntervalRef.current) {
                clearInterval(pollIntervalRef.current);
                pollIntervalRef.current = null;
            }
        };
    }, [enabled, fetchGameState]);

    return {
        room,
        myUnits,
        enemyUnits,
        round,
        myColor,
        hostWins,
        guestWins,
        error,
        fetchGameState,
        fetchEnemyUnits,
    };
}

/**
 * Hook for lobby operations
 */
export function useLobby() {
    const [isCreating, setIsCreating] = useState(false);
    const [isJoining, setIsJoining] = useState(false);
    const [isSearching, setIsSearching] = useState(false);
    const [isLeaving, setIsLeaving] = useState(false);
    const [error, setError] = useState<string | null>(null);

    const createLobby = useCallback(async (hostName: string) => {
        if (!isInitialized()) {
            setError('Not connected to Linera');
            return false;
        }

        setIsCreating(true);
        setError(null);

        try {
            const escapedName = escapeGqlString(hostName || 'Host');
            await gql(`mutation { createLobby(hostName: "${escapedName}") }`);
            setIsCreating(false);
            return true;
        } catch (e) {
            setError(e instanceof Error ? e.message : 'Failed to create lobby');
            setIsCreating(false);
            return false;
        }
    }, []);

    const joinLobby = useCallback(async (hostChainId: string, playerName: string) => {
        if (!isInitialized()) {
            setError('Not connected to Linera');
            return false;
        }

        setIsJoining(true);
        setError(null);

        try {
            const escapedHost = escapeGqlString(hostChainId);
            const escapedName = escapeGqlString(playerName || 'Guest');
            await gql(`mutation { joinLobby(hostChainId: "${escapedHost}", playerName: "${escapedName}") }`);
            setIsJoining(false);
            return true;
        } catch (e) {
            setError(e instanceof Error ? e.message : 'Failed to join lobby');
            setIsJoining(false);
            return false;
        }
    }, []);

    const searchPlayer = useCallback(async (playerName: string) => {
        if (!isInitialized()) {
            setError('Not connected to Linera');
            return false;
        }

        setIsSearching(true);
        setError(null);

        try {
            const escapedChain = escapeGqlString(LINERA_MATCHMAKER_CHAIN_ID);
            const escapedName = escapeGqlString(playerName || 'Player');
            await gql(`mutation { searchPlayer(orchestratorChainId: "${escapedChain}", playerName: "${escapedName}") }`);
            setIsSearching(false);
            return true;
        } catch (e) {
            setError(e instanceof Error ? e.message : 'Failed to search for player');
            setIsSearching(false);
            return false;
        }
    }, []);

    const leaveLobby = useCallback(async () => {
        if (!isInitialized()) return false;

        setIsLeaving(true);
        try {
            await gql(`mutation { leaveLobby }`);
            setIsLeaving(false);
            return true;
        } catch (e) {
            setError(e instanceof Error ? e.message : 'Failed to leave lobby');
            setIsLeaving(false);
            return false;
        }
    }, []);

    return {
        createLobby,
        joinLobby,
        searchPlayer,
        leaveLobby,
        isCreating,
        isJoining,
        isSearching,
        isLeaving,
        error,
        clearError: () => setError(null),
    };
}

/**
 * Hook for unit placement operations
 */
export function usePlacement() {
    const [isSubmitting, setIsSubmitting] = useState(false);
    const [error, setError] = useState<string | null>(null);

    const submitPlacement = useCallback(async (units: UnitPlacement[]) => {
        if (!isInitialized()) {
            setError('Not connected to Linera');
            return false;
        }

        setIsSubmitting(true);
        setError(null);

        try {
            // Convert units to GraphQL InputObject format
            const unitsInput = units.map(u => ({
                unitType: u.unitType, // camelCase as expected by async_graphql
                row: u.row,
                col: u.col,
            }));

            await gql(`
        mutation SubmitPlacement($units: [UnitPlacement!]!) {
          submitPlacement(units: $units)
        }
      `, { units: unitsInput });

            setIsSubmitting(false);
            return true;
        } catch (e) {
            setError(e instanceof Error ? e.message : 'Failed to submit placement');
            setIsSubmitting(false);
            return false;
        }
    }, []);

    const reportGameEnded = useCallback(async (winnerChainId: string) => {
        if (!isInitialized()) return false;

        try {
            const escaped = escapeGqlString(winnerChainId);
            await gql(`mutation { gameEnded(winnerChainId: "${escaped}") }`);
            return true;
        } catch (e) {
            console.error('[usePlacement] Report game ended error:', e);
            return false;
        }
    }, []);

    const reset = useCallback(async () => {
        if (!isInitialized()) return false;

        try {
            await gql(`mutation { reset }`);
            return true;
        } catch {
            return false;
        }
    }, []);

    return {
        submitPlacement,
        reportGameEnded,
        reset,
        isSubmitting,
        error,
        clearError: () => setError(null),
    };
}
