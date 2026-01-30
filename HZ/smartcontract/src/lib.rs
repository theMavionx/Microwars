use linera_sdk::linera_base_types::{ChainId, ContractAbi, ServiceAbi};
use serde::{Deserialize, Serialize};

pub struct MicroWarsAbi;

impl ContractAbi for MicroWarsAbi {
    type Operation = Operation;
    type Response = ();
}

impl ServiceAbi for MicroWarsAbi {
    type Query = async_graphql::Request;
    type QueryResponse = async_graphql::Response;
}

#[derive(Clone, Debug, Default, serde::Serialize, serde::Deserialize)]
pub struct MicroWarsParameters {
    pub matchmaking_chain_id: Option<ChainId>,
}


#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq, async_graphql::Enum)]
pub enum UnitType {
    Knight, // Cost: 3
    Trap,   // Cost: 1, Max 5
    Mage,   // Cost: 6
    Peka,   // Cost: 12
}

impl UnitType {
    pub fn cost(&self) -> u32 {
        match self {
            UnitType::Knight => 3,
            UnitType::Trap => 1,
            UnitType::Mage => 6,
            UnitType::Peka => 12,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, async_graphql::SimpleObject)]
#[graphql(rename_fields = "camelCase")]
pub struct Unit {
    pub unit_type: UnitType,
    pub id: u8,
    pub row: u8,
    pub col: u8,
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq, async_graphql::Enum)]
pub enum PlayerColor {
    Blue, // Host
    Red,  // Guest
}

#[derive(Debug, Clone, Serialize, Deserialize, async_graphql::SimpleObject)]
#[graphql(rename_fields = "camelCase")]
pub struct Player {
    pub chain_id: String,
    pub name: String,
    pub color: PlayerColor,
    pub ready: bool,
}

/// Player waiting in matchmaking queue (for orchestrator chain)
#[derive(Debug, Clone, Default, Serialize, Deserialize, async_graphql::SimpleObject)]
pub struct WaitingPlayer {
    pub chain_id: String,
    pub name: String,
    pub timestamp: u64, // Timestamp when player joined queue (in seconds since epoch)
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq, async_graphql::Enum)]
pub enum GameState {
    Searching,        // Player is in matchmaking queue
    WaitingForPlayer, // Host created lobby, waiting for guest to join
    Round1Setup,
    Round1Battle,
    Round2Setup,
    Round2Battle,
    Round3Setup,
    Round3Battle,
    GameEnded,
}

#[derive(Debug, Clone, Serialize, Deserialize, async_graphql::SimpleObject)]
#[graphql(rename_fields = "camelCase")]
pub struct Room {
    pub host: Player,
    pub guest: Option<Player>,
    pub state: GameState,
    pub winner: Option<String>,
}

#[derive(Debug, Serialize, Deserialize)]
pub enum Operation {
    CreateLobby { host_name: String },
    JoinLobby { host_chain_id: String, player_name: String },
    SearchPlayer { 
        orchestrator_chain_id: String, 
        player_name: String 
    },
    SubmitPlacement { units: Vec<UnitPlacement> },
    GameEnded { winner_chain_id: String }, 
    Reset,
    LeaveLobby,
}

#[derive(Debug, Clone, Serialize, Deserialize, async_graphql::InputObject)]
pub struct UnitPlacement {
    pub unit_type: UnitType,
    pub row: u8,
    pub col: u8,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub enum CrossChainMessage {
    JoinRequest { player_chain_id: ChainId, player_name: String },
    AcceptJoin { host_chain_id: ChainId, host_name: String }, 
    PlacementSubmitted { player_chain_id: ChainId, units: Vec<Unit> },
    StartRound,
    GameEndedReport { winner_chain_id: ChainId },
    NextRound { winner_chain_id: ChainId },
    PlayerLeft,
    // Matchmaking messages
    MatchmakingEnqueue {
        player_chain_id: ChainId,
        player_name: String,
    },
    MatchmakingStart {
        host_name: String,
        guest_chain_id: ChainId,
        guest_name: String,
    },
    MatchmakingFound {
        host_chain_id: ChainId,
        host_name: String,
        guest_name: String,
    },
}
