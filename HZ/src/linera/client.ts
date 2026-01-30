/**
 * Linera Client Module
 * Handles initialization and communication with Linera blockchain
 * Based on battleship-js example pattern
 */

import * as linera from '@linera/client';
import { Wallet } from 'ethers';
import { LINERA_FAUCET_URL, LINERA_APPLICATION_ID } from '../env';

// State management
let clientInstance: any = null;
let chainInstance: any = null;
let applicationInstance: any = null;
let currentChainId: string = '';
let currentMnemonic: string = '';

/**
 * Generate or retrieve mnemonic from localStorage
 * Uses ethers.Wallet.createRandom() for proper BIP39 mnemonic
 */
const getMnemonic = (): string => {
    try {
        const saved = localStorage.getItem('linera_mnemonic');
        if (saved) return saved;
    } catch { /* localStorage unavailable */ }

    // Generate new BIP39 mnemonic using ethers
    const generated = Wallet.createRandom();
    const phrase = generated.mnemonic?.phrase;
    if (!phrase) throw new Error('Failed to generate mnemonic');

    try {
        localStorage.setItem('linera_mnemonic', phrase);
    } catch { /* localStorage unavailable */ }

    return phrase;
};

/**
 * Ensure WebAssembly.instantiateStreaming fallback for browsers
 * that don't support application/wasm content type
 */
const ensureWasmFallback = () => {
    if (typeof WebAssembly === 'undefined') return;

    const wasmAny = WebAssembly as any;
    const original = wasmAny.instantiateStreaming;
    if (typeof original !== 'function') return;

    wasmAny.instantiateStreaming = async (source: Response | Promise<Response>, importObject?: WebAssembly.Imports) => {
        try {
            const res = source instanceof Response ? source : await source;
            const ct = res.headers?.get('Content-Type') || '';
            if (ct.includes('application/wasm')) {
                return original(Promise.resolve(res), importObject);
            }
            const buf = await res.arrayBuffer();
            return WebAssembly.instantiate(buf, importObject);
        } catch {
            const res = source instanceof Response ? source : await source;
            const buf = await res.arrayBuffer();
            return WebAssembly.instantiate(buf, importObject);
        }
    };
};

/**
 * Initialize Linera client
 * Creates wallet, claims chain, and sets up application connection
 */
export const initLinera = async (): Promise<{ chainId: string; success: boolean; error?: string }> => {
    ensureWasmFallback();

    try {
        // Initialize WASM module
        try {
            await linera.initialize();
        } catch { /* May already be initialized */ }

        // Get or create mnemonic
        currentMnemonic = getMnemonic();

        // Create signer from mnemonic
        const signer = linera.signer.PrivateKey.fromMnemonic(currentMnemonic);
        const owner = signer.address();

        // Connect to faucet
        const faucet = new linera.Faucet(LINERA_FAUCET_URL);

        // Create wallet and claim chain
        const wallet = await faucet.createWallet();
        const chainId = await faucet.claimChain(wallet, owner);

        // Create client instance
        clientInstance = await new linera.Client(wallet, signer, { skipProcessInbox: false });
        chainInstance = await clientInstance.chain(chainId);
        applicationInstance = await chainInstance.application(LINERA_APPLICATION_ID);

        currentChainId = chainId;

        console.log('[Linera] Initialized successfully');
        console.log('[Linera] Chain ID:', chainId);

        return { chainId, success: true };
    } catch (error) {
        const errorMessage = error instanceof Error ? error.message : 'Unknown error';
        console.error('[Linera] Initialization failed:', errorMessage);
        return { chainId: '', success: false, error: errorMessage };
    }
};

/**
 * Execute GraphQL query/mutation
 */
export const gql = async <T = any>(query: string, variables?: Record<string, any>): Promise<T> => {
    if (!applicationInstance) {
        throw new Error('Linera not initialized. Call initLinera() first.');
    }

    const payload: { query: string; variables?: Record<string, any> } = { query };
    if (variables) payload.variables = variables;

    const res = await applicationInstance.query(JSON.stringify(payload));
    const data = typeof res === 'string' ? JSON.parse(res) : res;

    if (data.errors?.length) {
        const msg = data.errors.map((e: any) => e.message).join('; ');
        throw new Error(msg);
    }

    return data.data as T;
};

/**
 * Get current chain ID
 */
export const getChainId = (): string => currentChainId;

/**
 * Check if client is initialized
 */
export const isInitialized = (): boolean => !!applicationInstance;

/**
 * Get application instance for direct access
 */
export const getApplication = () => applicationInstance;

/**
 * Get client instance for notifications
 */
export const getClient = () => clientInstance;

/**
 * Subscribe to notifications (NewBlock events)
 * Uses client.onNotification as per Linera docs
 */
export const onNotification = (callback: (notification: any) => void): (() => void) | null => {
    if (!clientInstance || typeof clientInstance.onNotification !== 'function') {
        console.warn('[Linera] onNotification not available, falling back to polling');
        return null;
    }

    const handler = (notification: any) => {
        try {
            // React to NewBlock notifications
            if (notification?.reason?.NewBlock) {
                console.log('[Linera] NewBlock notification received');
                callback(notification);
            }
        } catch (e) {
            console.error('[Linera] Notification handler error:', e);
        }
    };

    try {
        clientInstance.onNotification(handler);
        console.log('[Linera] Notification subscription active');
        // Linera client doesn't return unsub, so we return a no-op
        return () => { console.log('[Linera] Notification unsubscribe requested'); };
    } catch (e) {
        console.error('[Linera] Failed to subscribe to notifications:', e);
        return null;
    }
};

/**
 * Escape GraphQL string values
 */
export const escapeGqlString = (value: string): string =>
    value.replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\r/g, '\\r').replace(/\n/g, '\\n');
