#![cfg_attr(target_arch = "wasm32", no_main)]

mod state;

use linera_sdk::{
    linera_base_types::{ChainId, WithContractAbi},
    views::{RootView, View},
    Contract, ContractRuntime,
};
use microwars::{
    CrossChainMessage, GameState, MicroWarsAbi, MicroWarsParameters, Operation, Player, PlayerColor,
    Room, Unit, UnitType,
};
use state::MicroWarsState;

pub struct MicroWarsContract {
    state: MicroWarsState,
    runtime: ContractRuntime<Self>,
}

linera_sdk::contract!(MicroWarsContract);

impl WithContractAbi for MicroWarsContract {
    type Abi = MicroWarsAbi;
}

impl Contract for MicroWarsContract {
    type Message = CrossChainMessage;
    type InstantiationArgument = ();
    type Parameters = MicroWarsParameters;
    type EventValue = ();

    async fn load(runtime: ContractRuntime<Self>) -> Self {
        let state = MicroWarsState::load(runtime.root_view_storage_context())
            .await
            .expect("Failed to load state");
        MicroWarsContract { state, runtime }
    }

    async fn store(mut self) {
        self.state.save().await.expect("Failed to save state");
    }

    async fn instantiate(&mut self, _argument: ()) {
        self.state.room.set(None);
        self.state.my_units.set(Vec::new());
        self.state.enemy_units.set(Vec::new());
        self.state.coins.set(15);
        self.state.round.set(1);
    }

    async fn execute_operation(&mut self, operation: Operation) -> (){
        match operation {
            Operation::CreateLobby { host_name } => {
                let chain_id = self.runtime.chain_id().to_string();
                let room = Room {
                    host: Player {
                        chain_id: chain_id.clone(),
                        name: host_name,
                        color: PlayerColor::Blue, // Host is Blue
                        ready: false,
                    },
                    guest: None,
                    state: GameState::WaitingForPlayer,
                    winner: None,
                };
                self.state.room.set(Some(room));
                // Reset round wins for new game
                self.state.host_wins.set(0);
                self.state.guest_wins.set(0);
                self.state.round.set(1);
                self.state.coins.set(15);
            }
            Operation::JoinLobby { host_chain_id, player_name } => {
                let host_chain: ChainId = host_chain_id.parse().expect("Invalid host chain ID");
                let my_chain_id = self.runtime.chain_id();
                // Save my name for use when receiving AcceptJoin
                self.state.my_name.set(Some(player_name.clone()));
                self.runtime.send_message(
                    host_chain,
                    CrossChainMessage::JoinRequest {
                        player_chain_id: my_chain_id,
                        player_name,
                    },
                );
            }
            Operation::SearchPlayer { orchestrator_chain_id, player_name } => {
                let orchestrator: ChainId = orchestrator_chain_id.parse().expect("Invalid orchestrator chain ID");
                let player_chain_id = self.runtime.chain_id();
                
                // Save my name for use when receiving MatchmakingFound
                self.state.my_name.set(Some(player_name.clone()));
                
                // Create a local room with Searching state for UI display
                let chain_id = self.runtime.chain_id().to_string();
                let room = Room {
                    host: Player {
                        chain_id: chain_id.clone(),
                        name: player_name.clone(),
                        color: PlayerColor::Blue, // Will be assigned properly when matched
                        ready: false,
                    },
                    guest: None,
                    state: GameState::Searching,
                    winner: None,
                };
                self.state.room.set(Some(room));
                self.state.coins.set(15);
                self.state.round.set(1);
                // Reset round wins for new game
                self.state.host_wins.set(0);
                self.state.guest_wins.set(0);
                
                self.runtime.send_message(
                    orchestrator,
                    CrossChainMessage::MatchmakingEnqueue {
                        player_chain_id,
                        player_name,
                    },
                );
            }
            Operation::SubmitPlacement { units } => {
                let mut room = self.state.room.get().clone().expect("Room not found");
                if room.state != GameState::Round1Setup && room.state != GameState::Round2Setup && room.state != GameState::Round3Setup {
                    panic!("Not in setup phase");
                }

                // Check costs
                let current_coins = *self.state.coins.get();
                let mut total_cost = 0;
                let mut trap_count = 0;
                
                let mut valid_units = Vec::new();
                let mut next_id = 0;
                
                for placement in units {
                    total_cost += placement.unit_type.cost();
                    if placement.unit_type == UnitType::Trap {
                        trap_count += 1;
                    }
                    if trap_count > 5 {
                        panic!("Max 5 traps allowed");
                    }
                    
                    // Validate position (halves) - Traps can be placed anywhere!
                    let my_chain_id = self.runtime.chain_id().to_string();
                    let is_host = room.host.chain_id == my_chain_id;
                    
                    // Skip position validation for Traps - they can be placed anywhere
                    if placement.unit_type != UnitType::Trap {
                        if is_host {
                             // Blue: Rows 0-3
                             if placement.row > 3 {
                                 panic!("Blue can only place regular units on rows 0-3");
                             }
                        } else {
                            // Red: Rows 4-7
                            if placement.row < 4 {
                                 panic!("Red can only place regular units on rows 4-7");
                            }
                        }
                    }

                    valid_units.push(Unit {
                        unit_type: placement.unit_type,
                        id: next_id,
                        row: placement.row,
                        col: placement.col,
                    });
                    next_id += 1;
                }

                if total_cost > current_coins {
                    panic!("Insufficient coins. Cost: {}, Available: {}", total_cost, current_coins);
                }

                self.state.my_units.set(valid_units);
                
                // Update readiness in room
                let my_chain_id = self.runtime.chain_id().to_string();
                if room.host.chain_id == my_chain_id {
                    room.host.ready = true;
                } else if let Some(ref mut guest) = room.guest {
                    if guest.chain_id == my_chain_id {
                        guest.ready = true;
                    }
                }
                
                self.state.room.set(Some(room.clone()));

                // Notify other player
                let target_chain_id = if room.host.chain_id == my_chain_id {
                    if let Some(guest) = &room.guest {
                        guest.chain_id.clone()
                    } else {
                        panic!("No guest");
                    }
                } else {
                    room.host.chain_id.clone()
                };
                
                let my_chain = self.runtime.chain_id();
                let units_to_send = self.state.my_units.get().clone();
                
                if let Ok(target) = target_chain_id.parse::<ChainId>() {
                    self.runtime.send_message(target, CrossChainMessage::PlacementSubmitted { 
                        player_chain_id: my_chain,
                        units: units_to_send,
                    });
                }
                
                if self.is_host(&room) && self.both_ready(&room) {
                    self.trigger_start_round(&mut room);
                }
            }
            Operation::GameEnded { winner_chain_id } => {
                let room = self.state.room.get().clone().expect("Room not found");
                let _my_chain_id = self.runtime.chain_id().to_string();
                
                if self.is_host(&room) {
                    // Host: save our winner report
                    self.state.host_winner.set(Some(winner_chain_id.clone()));
                    
                    // Check if guest already reported
                    if let Some(_guest_winner) = self.state.guest_winner.get().clone() {
                        // Both have reported - verify and advance
                        let final_winner = winner_chain_id.clone(); // Trust host's report
                        self.state.host_winner.set(None);
                        self.state.guest_winner.set(None);
                        self.advance_level(final_winner);
                    }
                    // If guest hasn't reported yet, wait for GameEndedReport
                } else {
                    // Guest: send report to host
                    let host_chain: ChainId = room.host.chain_id.parse().expect("Invalid host chain");
                    self.runtime.send_message(host_chain, CrossChainMessage::GameEndedReport { 
                        winner_chain_id: winner_chain_id.parse().unwrap() 
                    });
                    // Note: guest_winner is cleared in advance_local_level when NextRound is received
                }
            }
            Operation::LeaveLobby => {
                let room = self.state.room.get().clone().expect("Room not found");
                let my_chain_id = self.runtime.chain_id().to_string();

                if room.host.chain_id == my_chain_id {
                     // Host leaving
                     if let Some(guest) = &room.guest {
                         if let Ok(guest_chain) = guest.chain_id.parse::<ChainId>() {
                             self.runtime.send_message(guest_chain, CrossChainMessage::PlayerLeft);
                         }
                     }
                     self.instantiate(()).await; // Reset self
                } else if let Some(guest) = &room.guest {
                    if guest.chain_id == my_chain_id {
                        // Guest leaving
                        let host_chain: ChainId = room.host.chain_id.parse().expect("Invalid host chain");
                        self.runtime.send_message(host_chain, CrossChainMessage::PlayerLeft);
                        self.instantiate(()).await; // Reset self
                    }
                }
            }
            Operation::Reset => {
                self.instantiate(()).await;
            }
        }
    }

    async fn execute_message(&mut self, message: Self::Message) {
        match message {
            CrossChainMessage::PlayerLeft => {
                // Determine if I am Host or Guest to decide how to react
                let mut room = self.state.room.get().clone().expect("No room");
                let my_chain_id = self.runtime.chain_id().to_string();
                
                if room.host.chain_id == my_chain_id {
                    // I am Host, Guest left.
                    room.guest = None;
                    room.state = GameState::WaitingForPlayer;
                    room.host.ready = false;
                    self.state.room.set(Some(room));
                    self.state.coins.set(15);
                    self.state.round.set(1);
                    self.state.my_units.set(Vec::new());
                    self.state.enemy_units.set(Vec::new());
                } else {
                    // I must be Guest (or observer?), Host left.
                    // Reset completely.
                    self.state.room.set(None);
                    self.state.my_units.set(Vec::new());
                    self.state.enemy_units.set(Vec::new());
                    self.state.coins.set(15);
                    self.state.round.set(1);
                }
            }
            CrossChainMessage::JoinRequest { player_chain_id, player_name } => {
                let mut room = self.state.room.get().clone().expect("No room created");
                
                // Check if guest slot is already taken
                if let Some(ref mut guest) = room.guest {
                    // If guest already set (matchmaking case) - verify it's the same player
                    if guest.chain_id == player_chain_id.to_string() {
                        // Update guest name and send AcceptJoin
                        guest.name = player_name;
                        self.state.room.set(Some(room.clone()));
                    } else {
                        // Different player trying to join - reject
                        return;
                    }
                } else {
                    // Normal join - set guest
                    room.guest = Some(Player {
                        chain_id: player_chain_id.to_string(),
                        name: player_name,
                        color: PlayerColor::Red,
                        ready: false,
                    });
                    // Transition to setup phase when guest joins
                    room.state = GameState::Round1Setup;
                    self.state.room.set(Some(room.clone()));
                }
                
                let my_chain_id = self.runtime.chain_id();
                self.runtime.send_message(player_chain_id, CrossChainMessage::AcceptJoin { 
                    host_chain_id: my_chain_id,
                    host_name: room.host.name.clone()
                });
            }
            CrossChainMessage::AcceptJoin { host_chain_id, host_name } => {
                let host_id = host_chain_id.to_string();
                // Get saved name from JoinLobby operation, or use default
                let my_saved_name = self.state.my_name.get().clone().unwrap_or_else(|| "Guest".to_string());
                let room = Room {
                    host: Player {
                        chain_id: host_id,
                        name: host_name,
                        color: PlayerColor::Blue,
                        ready: false,
                    },
                    guest: Some(Player {
                        chain_id: self.runtime.chain_id().to_string(),
                        name: my_saved_name,
                        color: PlayerColor::Red,
                        ready: false,
                    }),
                    state: GameState::Round1Setup,
                    winner: None,
                };
                self.state.room.set(Some(room));
                self.state.coins.set(15);
                self.state.round.set(1);
                // Reset wins for new game
                self.state.host_wins.set(0);
                self.state.guest_wins.set(0);
            }
            CrossChainMessage::PlacementSubmitted { player_chain_id, units } => {
                let mut room = self.state.room.get().clone().expect("No room");
                if room.host.chain_id == player_chain_id.to_string() {
                    room.host.ready = true;
                } else if let Some(ref mut guest) = room.guest {
                    if guest.chain_id == player_chain_id.to_string() {
                        guest.ready = true;
                    }
                }
                
                // Store opponent's units in enemy_units
                self.state.enemy_units.set(units);
                
                self.state.room.set(Some(room.clone()));
                
                if self.is_host(&room) && self.both_ready(&room) {
                    self.trigger_start_round(&mut room);
                }
            }
            CrossChainMessage::StartRound => {
                let mut room = self.state.room.get().clone().expect("No room");
                match room.state {
                    GameState::Round1Setup => room.state = GameState::Round1Battle,
                    GameState::Round2Setup => room.state = GameState::Round2Battle,
                    GameState::Round3Setup => room.state = GameState::Round3Battle,
                    _ => {}
                }
                self.state.room.set(Some(room));
            }
            CrossChainMessage::GameEndedReport { winner_chain_id } => {
                // Host receives this from guest
                let guest_winner_str = winner_chain_id.to_string();
                self.state.guest_winner.set(Some(guest_winner_str.clone()));
                
                // Check if host already reported
                if let Some(host_winner) = self.state.host_winner.get().clone() {
                    // Both have reported - use host's report as final winner
                    self.state.host_winner.set(None);
                    self.state.guest_winner.set(None);
                    self.advance_level(host_winner);
                }
                // If host hasn't reported yet, wait for host's GameEnded operation
            }
            CrossChainMessage::NextRound { winner_chain_id } => {
                // Guest receives this from host - update wins counter
                let room = self.state.room.get().clone().expect("No room");
                let winner_str = winner_chain_id.to_string();
                
                if winner_str == room.host.chain_id {
                    let wins = *self.state.host_wins.get();
                    self.state.host_wins.set(wins + 1);
                } else {
                    let wins = *self.state.guest_wins.get();
                    self.state.guest_wins.set(wins + 1);
                }
                
                self.advance_local_level();
            }
            CrossChainMessage::MatchmakingEnqueue { player_chain_id, player_name } => {
                // Orchestrator chain matching logic
                let waiting = self.state.waiting_player.get().clone();
                // Linera Timestamp is in microseconds, convert to seconds
                let current_timestamp = self.runtime.system_time().micros() / 1_000_000;
                const MAX_WAIT_SECONDS: u64 = 180; // 3 minutes
                
                // Check if waiting player is still valid (not expired)
                let valid_waiting = waiting.and_then(|w| {
                    if current_timestamp - w.timestamp <= MAX_WAIT_SECONDS {
                        Some(w)
                    } else {
                        // Expired - clear stale request
                        None
                    }
                });
                
                if let Some(waiting_player) = valid_waiting {
                    // We have a valid waiting player - time to match!
                    // waiting_player becomes host (Blue), new player becomes guest (Red)
                    
                    if let Ok(host_chain) = waiting_player.chain_id.parse::<ChainId>() {
                        // Send MatchmakingStart to host
                        self.runtime.send_message(host_chain, CrossChainMessage::MatchmakingStart {
                            host_name: waiting_player.name.clone(),
                            guest_chain_id: player_chain_id,
                            guest_name: player_name.clone(),
                        });
                    }
                    
                    // Send MatchmakingFound to guest
                    if let Ok(waiting_chain) = waiting_player.chain_id.parse::<ChainId>() {
                        self.runtime.send_message(player_chain_id, CrossChainMessage::MatchmakingFound {
                            host_chain_id: waiting_chain,
                            host_name: waiting_player.name.clone(),
                            guest_name: player_name,
                        });
                    }
                    
                    // Clear the queue
                    self.state.waiting_player.set(None);
                } else {
                    // No valid waiting player - add this player to queue with timestamp
                    self.state.waiting_player.set(Some(microwars::WaitingPlayer {
                        chain_id: player_chain_id.to_string(),
                        name: player_name,
                        timestamp: current_timestamp,
                    }));
                }
            }
            CrossChainMessage::MatchmakingStart {
                host_name,
                guest_chain_id,
                guest_name,
            } => {
                let chain_id = self.runtime.chain_id().to_string();
                let room = Room {
                    host: Player {
                        chain_id: chain_id.clone(),
                        name: host_name,
                        color: PlayerColor::Blue, 
                        ready: false,
                    },
                    guest: Some(Player {
                       chain_id: guest_chain_id.to_string(),
                       name: guest_name,
                       color: PlayerColor::Red,
                       ready: false,
                    }),
                    // Both players matched from matchmaking - go directly to setup phase
                    state: GameState::Round1Setup, 
                    winner: None,
                };
                self.state.room.set(Some(room.clone()));
                self.state.coins.set(15);
                self.state.round.set(1);
            }
            CrossChainMessage::MatchmakingFound { host_chain_id, host_name: _, guest_name: _ } => {
                let my_chain_id = self.runtime.chain_id();
                // Use saved name from SearchPlayer operation instead of message parameter
                let my_saved_name = self.state.my_name.get().clone().unwrap_or_else(|| "Guest".to_string());
                self.runtime.send_message(
                    host_chain_id,
                    CrossChainMessage::JoinRequest {
                        player_chain_id: my_chain_id,
                        player_name: my_saved_name, 
                    },
                );
            }
        }
    }
}

impl MicroWarsContract {
    fn is_host(&mut self, room: &Room) -> bool {
        room.host.chain_id == self.runtime.chain_id().to_string()
    }

    fn both_ready(&self, room: &Room) -> bool {
        room.host.ready && room.guest.as_ref().map(|g| g.ready).unwrap_or(false)
    }

    fn trigger_start_round(&mut self, room: &mut Room) {
        match room.state {
            GameState::Round1Setup => room.state = GameState::Round1Battle,
            GameState::Round2Setup => room.state = GameState::Round2Battle,
            GameState::Round3Setup => room.state = GameState::Round3Battle,
            _ => return,
        }
        self.state.room.set(Some(room.clone()));

        if let Some(guest) = &room.guest {
            if let Ok(guest_chain) = guest.chain_id.parse::<ChainId>() {
                self.runtime.send_message(guest_chain, CrossChainMessage::StartRound);
            }
        }
    }
    
    fn advance_level(&mut self, winner_chain_id: String) {
         let room = self.state.room.get().clone().expect("No room");
         
         // Increment win counter for the winner
         if winner_chain_id == room.host.chain_id {
             let wins = *self.state.host_wins.get();
             self.state.host_wins.set(wins + 1);
         } else {
             let wins = *self.state.guest_wins.get();
             self.state.guest_wins.set(wins + 1);
         }
         
         if let Some(guest) = &room.guest {
            if let Ok(guest_chain) = guest.chain_id.parse::<ChainId>() {
                self.runtime.send_message(guest_chain, CrossChainMessage::NextRound { 
                    winner_chain_id: winner_chain_id.parse().unwrap() 
                });
            }
        }
        self.advance_local_level();
    }
    
    fn advance_local_level(&mut self) {
        let mut room = self.state.room.get().clone().expect("No room");
        let current_round = *self.state.round.get();
        let next_round = current_round + 1;
        
        let coins = match next_round {
            2 => 30,
            3 => 50,
            _ => 0,
        };
        
        // Always clear winner reports for new round/game end
        self.state.host_winner.set(None);
        self.state.guest_winner.set(None);
        
        if next_round > 3 {
            room.state = GameState::GameEnded;
            // Determine overall winner based on round wins
            let host_wins = *self.state.host_wins.get();
            let guest_wins = *self.state.guest_wins.get();
            if host_wins > guest_wins {
                room.winner = Some(room.host.chain_id.clone());
            } else if guest_wins > host_wins {
                room.winner = room.guest.as_ref().map(|g| g.chain_id.clone());
            }
            // Reset state for potential new game
            self.state.my_units.set(Vec::new());
            self.state.enemy_units.set(Vec::new());
            self.state.coins.set(0);
        } else {
            room.host.ready = false;
            if let Some(ref mut guest) = room.guest {
                guest.ready = false;
            }
            
            room.state = match next_round {
                2 => GameState::Round2Setup,
                3 => GameState::Round3Setup,
                _ => GameState::GameEnded,
            };
            
            // Clear units for new round placement
            self.state.my_units.set(Vec::new());
            self.state.enemy_units.set(Vec::new());
            
            self.state.coins.set(coins);
            self.state.round.set(next_round);
        }
         self.state.room.set(Some(room));
    }
}
