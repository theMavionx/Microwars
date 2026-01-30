#![cfg_attr(target_arch = "wasm32", no_main)]

mod state;

use linera_sdk::{
    linera_base_types::WithServiceAbi,
    views::View,
    Service, ServiceRuntime,
};
use async_graphql::{Object, Request, Response, Schema};
use std::sync::Arc;
use microwars::{MicroWarsAbi, MicroWarsParameters, Room, Unit, PlayerColor, Operation, UnitPlacement};
use state::MicroWarsState;

pub struct MicroWarsService {
    state: Arc<MicroWarsState>,
    runtime: Arc<ServiceRuntime<Self>>,
}

linera_sdk::service!(MicroWarsService);

impl WithServiceAbi for MicroWarsService {
    type Abi = MicroWarsAbi;
}

impl Service for MicroWarsService {
    type Parameters = MicroWarsParameters;

    async fn new(runtime: ServiceRuntime<Self>) -> Self {
        let state = MicroWarsState::load(runtime.root_view_storage_context())
            .await
            .expect("Failed to load state");
        MicroWarsService {
            state: Arc::new(state),
            runtime: Arc::new(runtime),
        }
    }

    async fn handle_query(&self, request: Request) -> Response {
        let schema = Schema::build(QueryRoot {
            state: self.state.clone(),
            chain_id: self.runtime.chain_id().to_string(),
        }, MutationRoot {
            runtime: self.runtime.clone(),
        }, async_graphql::EmptySubscription)
        .finish();
        schema.execute(request).await
    }
}

struct QueryRoot {
    state: Arc<MicroWarsState>,
    chain_id: String,
}

#[Object]
impl QueryRoot {
    /// Get the current room state, including host, guest, and game status.
    async fn room(&self) -> Option<Room> {
        self.state.room.get().clone()
    }
    
    /// Get the units placed by the current player.
    async fn my_units(&self) -> Vec<Unit> {
        self.state.my_units.get().clone()
    }

    /// Get the units placed by the opponent. Only visible during battle.
    async fn enemy_units(&self) -> Vec<Unit> {
        self.state.enemy_units.get().clone()
    }

    /// Get the current coin balance for the player.
    async fn coins(&self) -> u32 {
        *self.state.coins.get()
    }
    
    /// Get the current round number (1, 2, or 3).
    async fn round(&self) -> u8 {
        *self.state.round.get()
    }

    /// Determine if the current player is Blue (Host) or Red (Guest).
    async fn my_color(&self) -> Option<PlayerColor> {
        if let Some(room) = self.state.room.get() {
            if room.host.chain_id == self.chain_id {
                return Some(PlayerColor::Blue);
            }
            if let Some(guest) = &room.guest {
                if guest.chain_id == self.chain_id {
                    return Some(PlayerColor::Red);
                }
            }
        }
        None
    }

    /// Get the number of rounds won by the host (Blue team).
    async fn host_wins(&self) -> u8 {
        *self.state.host_wins.get()
    }

    /// Get the number of rounds won by the guest (Red team).
    async fn guest_wins(&self) -> u8 {
        *self.state.guest_wins.get()
    }
}

struct MutationRoot {
    runtime: Arc<ServiceRuntime<MicroWarsService>>,
}

#[Object]
impl MutationRoot {
    /// Create a new lobby with the specified host name.
    async fn create_lobby(&self, host_name: String) -> String {
        self.runtime.schedule_operation(&Operation::CreateLobby { host_name });
        "Lobby creation scheduled".to_string()
    }

    /// Join an existing lobby hosted by the specified chain ID.
    async fn join_lobby(&self, host_chain_id: String, player_name: String) -> String {
        self.runtime.schedule_operation(&Operation::JoinLobby { host_chain_id, player_name });
        "Join lobby scheduled".to_string()
    }
    
    /// Leave the current lobby. If Host, closes room. If Guest, disconnects.
    async fn leave_lobby(&self) -> String {
         self.runtime.schedule_operation(&Operation::LeaveLobby);
         "Leave lobby scheduled".to_string()
    }

    /// Enqueue for matchmaking via the orchestrator.
    async fn search_player(&self, orchestrator_chain_id: String, player_name: String) -> String {
        self.runtime.schedule_operation(&Operation::SearchPlayer { 
            orchestrator_chain_id, 
            player_name 
        });
        "Search player scheduled".to_string()
    }

    /// Submit unit placement for the current round.
    async fn submit_placement(&self, units: Vec<UnitPlacement>) -> String {
        self.runtime.schedule_operation(&Operation::SubmitPlacement { units });
        "Placement submission scheduled".to_string()
    }

    /// Report that the game/round ended with a winner.
    async fn game_ended(&self, winner_chain_id: String) -> String {
        self.runtime.schedule_operation(&Operation::GameEnded { winner_chain_id });
        "Game ended report scheduled".to_string()
    }
    
    /// Reset the contract state significantly (for dev/debugging).
    async fn reset(&self) -> String {
        self.runtime.schedule_operation(&Operation::Reset);
        "Reset scheduled".to_string()
    }
}
