use linera_sdk::views::{linera_views, RegisterView, RootView, ViewStorageContext};
use microwars::{Room, Unit, WaitingPlayer};

#[derive(RootView, async_graphql::SimpleObject)]
#[view(context = ViewStorageContext)]
pub struct MicroWarsState {
    pub room: RegisterView<Option<Room>>,
    pub my_units: RegisterView<Vec<Unit>>, // Local units for the current player
    pub enemy_units: RegisterView<Vec<Unit>>, // Enemy units (revealed after game starts)
    pub coins: RegisterView<u32>,
    pub round: RegisterView<u8>,
    /// Matchmaking queue - player waiting for opponent (only used on orchestrator chain)
    pub waiting_player: RegisterView<Option<WaitingPlayer>>,
    /// Host's reported winner for current round (chain_id string)
    pub host_winner: RegisterView<Option<String>>,
    /// Guest's reported winner for current round (chain_id string)  
    pub guest_winner: RegisterView<Option<String>>,
    /// Number of rounds won by host
    pub host_wins: RegisterView<u8>,
    /// Number of rounds won by guest
    pub guest_wins: RegisterView<u8>,
    /// Local player name (saved during JoinLobby/SearchPlayer for use when receiving AcceptJoin)
    pub my_name: RegisterView<Option<String>>,
}
