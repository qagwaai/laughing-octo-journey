# Jax-First-Call

**2026-12-26 | Fresh-account flow, controlled restarts, distant assignment, live range loss and separate speakers verified**

Orion coordinates Nova (UI) and Forge (game state, seed and OpenAPI). The
first live proof is a new player scanning a mining ship, saving Captain Jax,
repairing the Scavenger Pod and calling him from Message Center. Jax answers
with his portrait and a text greeting. The player can reply without AI.

This tracker remains the source of truth for Jax-specific behavior and
acceptance evidence. Reusable NPC dialogue architecture decisions and daily
design gates are recorded in the
[NPC dialogue architecture plan](./npc-dialogue-architecture-2026-12-26.md).

This supersedes the first-character-only, automatic introduction proposed in
[Contacts M1](./contact-feature-2026-12-21.md#after-m1-jax).
No backward compatibility or migration is required. Use
fresh players and characters; this is not permission to reset existing data.

## Player journey and agreed rules

### 1. Find the ship during Cold Boot

- Forge seeds one stable NPC identity for **Jax**, the friendly miner from
  M-02, not a market owner. Seeding is not an introduction. Link the captain,
  approved portrait and ship by stable identities, never by display name.
- Each account gets one persistent encounter in Sol relative to its initial
  character's starting position, within the working Tier 1 scanner's **100 km**
  range. Do not move Jax to follow the player or create a new encounter on
  login, character switch or reseed. Other accounts must not see that instance.
- Show the same ship in the exterior scene, Sol system list and Viewer. The
  position used for scanning and communication must agree with those views.
  Seeing a ship does not grant a contact or reveal its captain before scanning.
- Start the Scavenger Pod with a **working Tier 1 Sensor Array** and a
  **working transponder** in base inventory. Preserve other starting damage.
  A missing or damaged scanner prevents all scans, including asteroids and
  ships. Explain the problem; never grant a successful scan from a timer alone.
  A working scanner is necessary _before_ the repair objective in Cold Boot.
- In debug builds, **Target Iron** selects scanned Iron immediately. If none
  is scanned, one click requests a real Forge scan of a known Iron asteroid
  and targets it on success. Do not target an arbitrary body, reveal material
  on refusal, bypass scanner checks or grant progress locally.
- A transponder broadcasts its own ship's identity only. A missing or damaged
  transponder sends no details. The player's own transponder is not required
  to receive Jax's broadcast or place a call. A scan without a broadcast must
  not manufacture a captain or offer a new contact.

### 2. Scan and explicitly add the captain

Apply the same discovery rules to **all equipped NPC ships with identified
captains**, not a special case for Jax. Forge validates the scan against the
active ship, working equipment, target and range. A successful identification
can be revisited after the pointer leaves or the player reconnects.

| Transponder field | Jax encounter     |
| ----------------- | ----------------- |
| Ship name         | Prospector’s Luck |
| Home port         | Mars Station      |
| Destination       | Local mining site |
| Captain           | Jax               |

**Mars Station** is the approved transponder text, not a lookup key for
the seeded **Mars Orbital Market**. Resolve repair stations separately.

Pin the completed scan until dismissed or replaced. Selecting an identified
ship reopens its details. **Add to Contacts** saves the captain, not the ship.
Show saved state on confirmation. Skipping is allowed; the player can add
later without rescanning. A failed save must remain retryable. Repeated
clicks, retries and discoveries by other characters must not create duplicates.

**The fleet owns the address book; the character speaks.** Any character
who encounters Jax can unlock him for the account. All characters on that
account see the same contacts. Record the actual speaker on each call.
Jax remembers conversations with that character, not everything another
fleet member told him. Keep search, paging, refresh and unavailable entries.
Being saved, available and currently callable are distinct conditions.

### 3. Make the first call a required mission

| Forge-confirmed event                                     | Required result                                                                                                                                                       |
| --------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Before `first-target` is `completed`                      | Scanning and saving are allowed. The first call is locked. A repair animation or local step is not proof of completion.                                               |
| `first-target` becomes `completed`                        | Immediately auto-assign Jax-First-Call once per account to the completing character. Credit a previously saved Jax; otherwise guide the player to scan, add and call. |
| Mission active                                            | Only the assignee can finish it. No abandon option. Gate M-01 (The Local Hub), not flight, side missions or unrelated play. Rejoining resumes the existing objective. |
| Dial cancelled, refused or disconnected before answer     | Do not complete the mission. Explain the outcome and allow retry.                                                                                                     |
| Jax answers the assignee and Forge records the connection | Complete once and release M-01, even if the player hangs up before replying. Keep the conversation open. No additional reward or dialogue choice is required.         |
| Repeat call or reconnect                                  | Preserve completion. Do not reassign the mission, duplicate progress or award another unlock.                                                                         |
| Deletion requested for the assignee                       | Block deletion until the required call is complete and explain why. Do not transfer the mission.                                                                      |

**Repair gate (owner decision after the live test):** Destroying the asteroid
and printing the Hull Patch Kit are intermediate steps. Neither completes
`first-target`. Before accepting its first completion, Forge must verify the
character's starter Pod was repaired from persisted ship state, not just a
client progress report. A rejection must leave the objective recoverable,
with no call assignment or unlock. Do not revert an existing completion.

Jax starts about **10.64 km from the account's first Pod**, not necessarily
from the mission assignee. If a different character completes `first-target`
first, that character may start outside call range even when Jax is already
saved. The assignee must get within 599,584.916 km of the original encounter
to call. Neither the encounter nor the mission moves to another character.

Forge does not assign an explicit starter drive profile. Nova's
[Tier 1 fallback](../src/app/model/math/drive-profile.ts) of 0.5 AU is not
proof that a route is available or that the ship will stay in call range.
Use actual separation. Naming the nearest station does not guarantee that
the Pod can reach it.
If the player skips the scan, keep the unidentified ship targetable in Sol
and guide the player back within **scan** range. Preserve the later M-02 blueprint
handoff as a subsequent encounter, not another first introduction.

### 4. Call through Message Center

1. Select **Video Call** on a saved contact. Only Forge can mark a contact
   callable. Recheck the speaker, target, progression and current positions
   when dialing. A stale contact row cannot authorize a call.
2. Open **Message Center → Calls** in the left panel. Preserve the primary
   scene, right panel and flight controls. Show connecting, then the approved
   portrait, text dialogue and selectable authored replies. This is simulated
   NPC video: no camera, microphone, live media, animation or text-to-speech.
3. Place an accessible **Hang up** button over the portrait. Navigating to
   another panel keeps the call active with a compact return/hang-up control.
   Do not pause flight, steal flight input or force the player back to Calls.
4. On signal loss, stop accepting replies, turn the portrait grayscale and
   overlay **Disconnected**. Distinguish this from a manual hang-up. Ignore
   late responses from ended calls. Allow a new call when eligible again.
5. Show a fleet-wide call log. Each entry lists the speaker, captain, time
   and outcome. Dialogue memory stays individual to each speaker. Keep dialogue
   history in Forge, not in a player-readable transcript. Localize UI,
   mission guidance and authored dialogue in English and Italian.

**Signal travel.** Forge uses authoritative positions at a common time, not
scene coordinates, a client estimate or network ping. For separation `d` in
km, one-way delay is `d / 299792.458` seconds. Display the estimate with
its direction labeled. Simulate both legs of a player reply and Jax's response;
do not add the same delay independently in both clients and server. Model
processing time is not signal travel.

| Separation     |   One way | Reply round trip, excluding processing | Range decision      |
| -------------- | --------: | -------------------------------------: | ------------------- |
| 100 km         | ~0.334 ms |                              ~0.667 ms | In range            |
| 299,792.458 km |       1 s |                                    2 s | In range            |
| 599,584.916 km |       2 s |                                    4 s | In range, inclusive |
| 599,584.917 km |      >2 s |                                   >4 s | Out of range        |

Compare before rounding. Beyond two light-seconds, disable Video Call,
explain the distance limit and mark asynchronous messaging as forthcoming.
Do not queue a fake message. Re-evaluate during flight and disconnect on
loss of range. Missing position information is not zero distance.

### 5. Dialogue, memory and optional local AI

**Only approved first greeting:**

> Hello! Looks like you might be in a bit of trouble...

- The owner liked the tone and [dialogue](../../solid-train/src/model/jax-dialogue.js):
  repairs, trust before requesting a tow, goodbye and repeat-call greetings.
  No added training, mining objectives or mission rewards in this exchange.
- Forge retains ordered conversation history for each speaker and NPC across
  calls, reconnects and restarts. Record authored and AI-assisted turns in
  the same history, including who spoke and which call they belong to. Use
  prior turns in both modes without leaking another character's memories.
  Keep stored facts separate from what an NPC recalls. Fuzzy recall and
  long-term summarization policy are not part of this first call.
- **In this milestone:** prototype optional Forge ↔ LM Studio integration.
  [Forge startup](../../solid-train/src/server.js) probes LM Studio once
  alongside game clock initialization, with a 1.5 second timeout. Only an
  `llm` with a loaded instance ID enables `ai-assisted`. If LM Studio is
  unreachable, empty, slow or returns invalid data, Forge logs the outcome
  and starts in `authored-only` mode. Restart Forge to refresh this snapshot.
- The [welcome contract](http://localhost:3000/openapi/realtime/openapi.yaml)
  requires [dialogueMode](http://localhost:3000/schemas/welcome-event.schema.json)
  on connection and reconnection. [Nova's socket service](../src/app/services/socket.service.ts)
  clears the mode on disconnect or invalid input. Show authored choices in
  both modes and offer free text only for an explicit `ai-assisted` value.
  Nova never contacts LM Studio directly.
- A loaded chat model is required. An embedding model, or a model only listed
  by OpenAI-compatible `GET /v1/models`, does not count. On 2026-12-22 Orion
  confirmed read-only that LM Studio's `GET /api/v1/models` reported one
  loaded instance of `qwen_qwen3.5-9b`. It reported none for
  `qwen_qwen3.5-4b` and `text-embedding-nomic-embed-text-v1.5`.
  `GET /api/v0/models` agreed: `state=loaded` for the 9B model and
  `not-loaded` for the others.
- **AI-assisted scope approved 2026-12-26:** In addition to repairs and tow,
  Jax may answer questions about authoritative game rules and help the
  speaking character with missions when he has been given the relevant
  context. Jax has just met the character: do not pass hidden active-mission
  state to him automatically. For this phase, use only mission details the
  character explicitly shares with Jax in conversation; scripted disclosure
  is not in scope. Mission help is advice only: generated dialogue cannot
  advance a mission, grant items, perform a tow or change game state. Do not
  expose another character's mission or conversation memory.
- “Latest news” means news from a future shared in-game feed available to
  characters and NPCs, not real-world news. Do not offer or answer latest-news
  questions as current until that feed exists and its authoritative entries
  are available to Jax. News items need no attribution in game.
- **Proposed 2026-12-29, not implemented:** as part of the cold-boot and
  first-target missions, Jax gets the character to Mars station so the player
  learns to navigate and walk through a station. He introduces the vendor
  there: "Mention my name and they'll give you 10% off." It sounds like a tall
  tale but is true. The discount applies once and is granted by the game, not
  by dialogue.
- **Station knowledge (revised 2026-12-29):** keep the existing closest-station
  line. It is a server lookup from the speaking ship's position, and station
  locations are public knowledge. It does not confirm repair services or a
  feasible route. Broader or stale NPC knowledge remains future work.
- **Future observation and grounding (2026-12-30; not implemented):** Jax may
  speak in character about what the player reports or what Jax can observe,
  without turning either into an unsupported diagnosis. Visual inspection and
  sensor evidence need design; a news warning alone does not establish local
  conditions. The first prototype question is reviewed in the
  [NPC dialogue architecture plan](./npc-dialogue-architecture-2026-12-26.md);
  review of the remaining questions continues before Gate 2.
- **Future speech style (owner, 2026-12-30; not implemented):** each NPC has a
  stable speech style alongside home and temperament. The
  [architecture plan](./npc-dialogue-architecture-2026-12-26.md) lists ten
  initial styles and calls for testing their combinations. The owner's current
  thinking for Jax is patient-gruff with a storytelling style; untested. Jax is
  male (he/him); gender is separate from speech style.
- **For Nova, long replies (owner, 2026-12-30; not implemented):** the Calls
  UI must support long NPC replies while keeping replying comfortable. A shift
  from the left pane to a right pane is being considered; no layout is decided.
  See the [NPC dialogue architecture plan](./npc-dialogue-architecture-2026-12-26.md).
- **Future time dialogue (owner, 2026-12-29; not implemented):** Jax and the
  player can clarify whether a time unit is local or standard, then continue
  in that shared frame while it remains clear, rather than repeating both
  units every turn. The game supplies any needed conversions. Jax's home
  calendar and the persistence of the shared frame are not yet decided; see
  the [NPC dialogue architecture plan](./npc-dialogue-architecture-2026-12-26.md).
- In `authored-only` mode, keep the existing authored choices as the usable
  path and do not show a typed-question field. In AI mode, if a question
  cannot be answered from an authorized source, say so briefly, preserve the
  typed question, and leave authored choices usable.
- No model, timeout, disconnect or unusable response must block progression:
  show a short status, preserve the conversation and continue with authored
  choices. Do not count a failed generation as a delivered reply.
- Provide only Jax's permitted facts and relevant speaker history to the
  model. Forge owns mission completion and game effects; generated text cannot
  grant items, advance missions or change facts. Start with a bounded prototype
  and review sample conversations before allowing generated dialogue.
  See [Forge's NPC research](../../solid-train/docs/ai-npc-2026-11-07.md)
  and [memory versus retention](../../solid-train/docs/ai-npc-2026-11-07.md#4-story-arc-memory-and-persistence-layer).

## Portrait handoff

The owner supplied [Jax's portrait](../public/images/portraits/angular__medium__short-crop__silver__almond__amber__warm__none__full-beard__brow-left__none.jpeg)
(1024 × 1024 JPEG). Use these exact values for Jax's NPC bust so Nova's
[portrait filename builder](../src/app/page/character/components/character-preview-image/character-preview-image.ts)
resolves the supplied image without a name-based override:

| Face      | Skin     | Hair style   | Hair color | Eyes     | Eye color | Expression | Apparel | Facial hair  | Scar        | Tattoo |
| --------- | -------- | ------------ | ---------- | -------- | --------- | ---------- | ------- | ------------ | ----------- | ------ |
| `angular` | `medium` | `short-crop` | `silver`   | `almond` | `amber`   | `warm`     | `none`  | `full-beard` | `brow-left` | `none` |

**Midjourney prompt (draft):**

> Single centered portrait bust of Jax, a grizzled veteran human asteroid
> miner and friendly captain of a working mining ship. Photorealistic, premium
> hard sci-fi game character concept art. Camera pulled back slightly, entire
> head in frame, clear space above hair, shoulders and upper chest visible,
> face occupies about 40% of image height. Angular face, weathered medium
> skin, short-cropped silver hair, dense full silver beard with darker streaks,
> almond-shaped amber eyes, small scar through left brow, warm expression
> with a hint of concern. Faded work shirt, no collar. Lived-in mining ship
> cockpit, worn metal, subtle instrument glow, distant sunlit rock fragments
> beyond reinforced glass, softly out of focus. Soft frontal key light,
> balanced fill on both sides, gentle catchlights in both eyes, even detail
> across forehead, cheeks, nose and beard. No dramatic top light or deep
> shadows. No helmet, mask, goggles, tattoos or fantasy elements. Clean
> production-ready character UI asset, square crop, no text, no watermark. --ar 1:1

## Discovery and contract gate

**2026-12-22: published and reviewed.** The [served OpenAPI](http://localhost:3000/openapi.yaml)
is authoritative. The original contract could list only one character's
contacts and read a known NPC's portrait. The table below records that
initial discovery, not the current implementation.

| Evidence from read-only discovery                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          | Required change                                                                                                                                                                                                    |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Nova's [exterior scene](../src/app/scene/ship-exterior/ship-scene-context.ts) uses a fixed Jax ship. [Ship scanning](../src/app/scene/ship-exterior/ship-exterior-bare-scene.component.ts) is local and hover-dependent. [Sol details](../src/app/page/game/solar-system-details-facade.ts) and [Viewer](../src/app/page/game/viewer-data-facade.ts) request player-owned ships.                                                                                                                                                           | Resolve one authorized encounter across views without presenting the NPC ship as fleet property. Persist identification and validate the captain from the broadcast.                                               |
| Forge's [findShipsNearPosition](../../solid-train/src/db/service.js) searches standalone ship records by system, position and radius without requiring a market. It filters by ownership only when `ownerTypes` is nonempty.                                                                                                                                                                                                                                                                                                               | Consider reusing this lookup for Jax independently of markets. Validate account visibility and the active ship's actual position before authorizing a scan or call.                                                |
| The [market handler](../../solid-train/src/handlers/market-list-by-location-message-handler.js) filters both database and in-memory ships to `npc-pirate`, deduplicates by ship ID and caps the feed at 16. The [market contract](http://localhost:3000/openapi/market/openapi.yaml) exposes it only under `markets[].route.encounterShips[]`, so no returned market means no feed. The [schema](http://localhost:3000/schemas/market-list-by-location-response.schema.json) allows a null `npcId`.                                        | Support friendly NPC ownership and captain identification without treating Jax as a pirate or depending on a market result. A feed entry alone does not establish proximity or identify a captain.                 |
| Forge's [starter placement](../../solid-train/src/model/starter-belt.js) varies by character. [Character creation](../../solid-train/src/handlers/character-add-message-handler.js) supplies a damaged Sensor Array. [Subsystem backfill](../../solid-train/src/handlers/context/starter-subsystem-items.js) adds only missing subsystem types as damaged on `cold-boot-scripted` Pods; it does not overwrite existing items. [Purchased Pods](../../solid-train/src/handlers/context/market-service.js) receive intact catalog equipment. | Align starter creation and backfill with the working Tier 1 Sensor Array and transponder requirement. Preserve other starting damage. Confirm separately whether the purchased Pod catalog includes a transponder. |
| Forge's [NPC seed](../../solid-train/src/model/solar-system-npc-seed.js) covers market owners, not Jax. [Contact storage](../../solid-train/src/db/models/character-contact-model.js) is character-specific.                                                                                                                                                                                                                                                                                                                               | Support a non-market captain, NPC bust, account encounter and shared address book without sharing speaker memory.                                                                                                  |
| [Forge](../../solid-train/src/model/mission.js) and [Nova](../src/app/model/catalog/mission-catalog.ts) currently unlock M-01 directly from `first-target`. [Calls](../src/app/page/game/message-center.html) is a placeholder.                                                                                                                                                                                                                                                                                                            | Update both progression paths and implement authoritative assignment, connection, completion, recovery and log behavior.                                                                                           |
| Forge now detects loaded chat models at startup. The [local benchmark](../../solid-train/scripts/bench-local-models.js) is not an NPC conversation service.                                                                                                                                                                                                                                                                                                                                                                                | Implement typed questions separately from the mandatory authored path.                                                                                                                                             |

### Published integration points

- [Communications](http://localhost:3000/openapi/communications/openapi.yaml)
  and [schemas](http://localhost:3000/schemas/communications.schema.json):
  `encounter-list`, `target-scan`, `contact-add`, `npc-call` and `call-log`
  are private Socket.IO request/response operations, not HTTP endpoints.
  Use a fresh correlation UUID for each request and the same call ID on a dial retry.
- The [captain seed](../../solid-train/src/model/captain-seed.js) links
  `npc-jax` to a Tier 1 Mining Skiff, labelled **Unidentified mining ship**
  until identified. Its fixed offset is `(-9, 1.4, 5.5)` km from the first
  starter position. Use the supplied encounter and ship IDs across views.
  Re-scan a changed captain.
- `target-scan` records the existing asteroid's scan state on Forge without
  mining or changing ore. A `celestial-body-upsert` alone cannot mark an
  existing unscanned asteroid as scanned. Nova reveals the result only
  after confirmation and sends no second write.
- [Fleet Contacts](http://localhost:3000/openapi/contact/openapi.yaml)
  reports call eligibility for the current speaker and ship.
  [Missions](http://localhost:3000/openapi/mission/openapi.yaml) returns
  the assignee, encounter and `scan` / `add` / `call` / `completed` objective.
  On first completion, send `mission-upsert` only after `ship-upsert`
  succeeds. Forge requires an intact persisted starter Pod with matching
  player and character ownership. `success: false`, `reason: repair-required`
  has no `mission` and unlocks nothing. Retry after the repair is saved.
  [Character deletion](http://localhost:3000/openapi/character/openapi.yaml)
  identifies a blocked deletion with `first-call-required`.
- Poll active calls every 500 ms, including minimized calls. Recheck after
  movement and recover using the fleet log. A 30-second polling gap expires
  the call on the next read. Reject stale revisions. Only current dialogue
  is delivered, not the stored history. An ineligible dial fails without
  creating a log entry. A captain becoming unavailable while connecting
  returns `refused`. While `pending`, the line is null and choices empty.
  `goodbye` ends the call with a final line. AI mode accepts one question of
  1–240 characters per answered revision, not per call. Local generation
  has a three-second limit, separate from signal time. The dial `locale`
  fixes the dialogue and choice language for the whole call; later actions
  may send `locale`, but Forge ignores it.
  Use [NPC bust read](http://localhost:3000/openapi/bust/openapi.yaml) for the portrait.
  All six bust request schemas reject unknown properties and require a UUID
  `correlationId`, so Nova must not send `correlationSource` on bust requests.

## Delivery tracker

Orion records the date and evidence beside each checked item. Discovery is
not implementation. Work proceeds in dependency order, contract first.

- [x] **Orion + owner, 2026-12-22:** Recorded scope, fleet model, mission,
      equipment, range, portrait and optional AI decisions in this draft.
- [x] **Nova + Forge, 2026-12-22:** Completed read-only discovery and live
      contract gap review summarized above. No runtime acceptance tests yet.
- [x] **Owner + Orion, 2026-12-22:** Received the portrait and renamed it
      without changing its bytes. Nova's filename builder resolved the file on disk.
- [x] **Orion, 2026-12-22:** After the Nova restart, the portrait URL returned
      HTTP 200 (`image/jpeg`, 406,509 bytes). Its SHA-256 matched the local file.
- [x] **Owner, 2026-12-22:** Approved the plan and authorized contract-first
      implementation. Seed changes must use the existing versioning mechanism.
      The owner may stop Forge for exclusive database work; only one Forge
      server runs at a time.
- [x] **Forge + Orion, 2026-12-22:** Published and validated the welcome
      schema. After the owner restarted Forge with `qwen_qwen3.5-9b` loaded,
      a real Socket.IO connection and reconnect both received `ai-assisted`.
- [x] **Orion, 2026-12-22:** [Forge startup tests](../../solid-train/test/server.test.js)
      verified the welcome mode with an unreachable port, no loaded chat
      model, a loaded chat model, invalid data and a stalled response body.
      [Nova socket tests](../src/app/services/socket.service.vitest.ts) passed
      44/44, including reconnect and invalid mode handling.
- [x] **Forge + Nova + Orion, 2026-12-22:** Reviewed the published operations,
      success and failure shapes, scanner tiers and call rules above.
- [x] **Orion, 2026-12-22:** Validated all 14 components of the
      [synthetic CI seed](../scripts/create-e2e-seed-package.mjs) with the
      Forge captain. The actual seed descriptor resolved to the original
      served JPEG byte for byte. This did not seed the development database.
- [x] **Orion, 2026-12-22:** Implemented operational scanner checks,
      [encounter discovery](../src/app/services/encounter.service.ts),
      pinned scan results, explicit save, Sol targeting and Viewer rendering
      without fleet ownership. Removed the unconditional Jax scenery.
- [x] **Orion, 2026-12-22:** Integrated [first-call progress](../src/app/services/first-call-progress.service.ts),
      [Mission Board gating](../src/app/page/game/mission-board.ts), exterior
      guidance, deletion feedback and English/Italian labels.
- [x] **Forge, 2026-12-22:** Implemented fleet persistence, encounter and
      equipment checks, mission assignment, [calls and summaries](../../solid-train/src/handlers/context/npc-calls.js)
      and speaker-specific turns. Verified offline, not against live MongoDB.
- [x] **Forge + Orion, 2026-12-22:** Staged and verified the complete 1.0.5
      candidate offline. Orion independently matched its SHA-256 (see below).
- [x] **Nova + Orion, 2026-12-22:** Integrated [Contacts](../src/app/page/game/contacts.html),
      [Calls](../src/app/page/game/calls-panel.html), the [compact dock](../src/app/component/active-call-dock.html)
      and the fleet log. Verified Add and answer refreshes in Chromium with
      mocked socket responses.
- [x] **Orion, 2026-12-22:** Live `npc-bust-read` succeeded for `npc-jax`.
      Both calls displayed the supplied 1024 × 1024 portrait.
- [x] **Owner + Orion, 2026-12-22:** Reviewed the dialogue and tone. Checked
      the station named in the repair reply against the Sol chart below.
- [x] **Owner, 2026-12-22:** Installed the staged 1.0.5 package and restarted
      Forge, which logged `[seed] Package 1.0.5 applied successfully` at
      22:18:16 UTC.
- [x] **Owner + Forge + Orion, 2026-12-22:** Verified the fresh-account flow
      and two controlled restarts that reported `[seed] Package 1.0.5 is current`.
      See [the evidence](#fresh-account-retest-and-controlled-restarts).
- [x] **Nova, 2026-12-22:** Updated the [bust adapter](../src/app/services/bust-descriptor-adapter.service.ts)
      and request models. All six operations use UUIDs and omit `correlationSource`.
      Verified the emitted keys and retested the character pages.
- [x] **Nova, 2026-12-22:** Added call, dock, recovery and signal-loss
      coverage. All three typecheck targets and the Angular build passed.
- [x] **Orion, 2026-12-22:** Verified live authored dialogue, typed-question
      fallback, a second authored reply, flight, the dock and the fleet log.
- [x] **Forge + Orion, 2026-12-22:** Removed mission completion from drone
      launch. The [mission handler](../../solid-train/src/handlers/mission-upsert-message-handler.js)
      checks the saved starter Pod before accepting completion. Verified
      rejection before repair, acceptance after repair and the M-01 lock.
- [x] **Nova, 2026-12-22:** Shows `repair-required` in English and Italian,
      keeps repair active and retries without consuming another kit. A
      [browser test](../e2e/tests/first-target-full-mission-flow.spec.ts)
      covers rejection and retry. Orion reran the related specs.
- [x] **Nova, 2026-12-22:** Restored debug-only one-click Iron targeting
      through a real scan. The [browser tests](../e2e/tests/ship-exterior-test-utils.spec.ts)
      passed 12/12, including refusal, target mismatch and success. Nova
      also reported 14/14 focused unit tests, typecheck and build passed.
- [x] **Forge, 2026-12-22:** Corrected local tone selection. Both synthetic
      topic pairs returned a valid result within the three-second limit.
- [x] **Owner + Orion, 2026-12-22:** Retested the assignment gate, debug
      scan and a typed reply on a fresh account.
- [x] **Forge, 2026-12-22:** After a restart, guarded requests load the
      saved character list once. Successful call polls log at `trace`.
      Verified live after the second controlled restart.
- [x] **Orion + owner, 2026-12-26:** Coordinated focused automated tests and
      owner-operated login on the running development servers. Evidence is
      recorded below. Prettier was deferred until wrap-up.

## Acceptance and evidence

| ID  | Verification required                                                                                                                                                                                                                                                                                                                                                                                                                                        | Evidence / status                                                                                                                                                                                                                                                             |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| J1  | Fresh seed and rerun: one Jax identity and approved portrait, no automatic contact. Two accounts get distinct persistent placements within 100 km of their starts. Exterior, Sol list and Viewer agree.                                                                                                                                                                                                                                                      | 1.0.5 applied and earlier controlled restarts reported current. Two fresh accounts got distinct encounters, both 10.64 km from their first Pods and identifying `npc-jax`. Rejoin preserved both; the account X exterior, Sol list and Viewer agreed.                         |
| J2  | Fresh pod can scan the required asteroid and Jax. Damaged scanner blocks both. A damaged sender reveals no broadcast; a damaged receiver transponder does not prevent scanning. Test another equipped NPC captain.                                                                                                                                                                                                                                           | Live Pod scanned Jax and Iron. Mocked Chromium verified hover refusal, retry and no duplicate write. Scanner and second captain tested in Vitest.                                                                                                                             |
| J3  | Dismiss and reopen identified ship after reconnect. Verify four fields, save once under retry, share across characters, isolate accounts. Verify non-callable contacts stay non-callable.                                                                                                                                                                                                                                                                    | Live scan showed all four fields; account X saved Jax and shared him with its other character. Account Y had no contact. Identification survived Y rejoin. Mocked reconnect, retry and captain changes passed.                                                                |
| J4  | Test early Add and skipped scan. Only `first-target` completion assigns once. M-01 stays locked through cancellation, failed call and wrong speaker. Test a distant second character completing first: verify refusal outside range and unlock only when that assignee connects in range. Side missions remain available.                                                                                                                                    | Launch gate corrected. Live distant assignee refused, wrong speaker refused, cancellation left M-01 locked. In-range answer unlocked it after controlled repositioning, not a demonstrated travel route.                                                                      |
| J5  | Verify every distance row above with controlled positions and clock, including actual reply timing. Exercise moving out of range, missing position, mid-call disconnect, late reply and manual hang-up.                                                                                                                                                                                                                                                      | [Forge offline tests](../../solid-train/test/communications.test.js) verified both legs at all three in-range distances, refusal at 599,584.917 km and missing position. Live forward flight cut off a pending reply; reverse flight allowed a new call.                      |
| J6  | **Primary live proof:** owner signs in with a fresh player on [Nova](http://localhost:4200). Scan, add, repair, call Jax via Contacts using real Forge. Verify portrait, exact greeting, reply, mission completion, panel switching, uninterrupted flight, hang-up and log.                                                                                                                                                                                  | Live call checks passed on a new character in an existing account. After the J4 correction, fresh account `qagwaai2` passed the real scan, repair gate, portrait, exact greeting, typed reply, hang-up and log.                                                               |
| J7  | Repeat after reconnect and controlled Forge restart. Verify speaker-specific history and no duplicate log/mission entries. Exercise English and Italian, including unavailable and disconnected states.                                                                                                                                                                                                                                                      | Live Italian redial recalled the tow topic. Two controlled restarts preserved progress and memory. Two speakers on one fresh fleet subsequently received independent first greetings and distinct repairs/tow recalls in the shared log test.                                 |
| J8  | Start Forge with LM Studio stopped, then with no chat model loaded. In both cases, Forge starts and reports `authored-only` mode. Nova shows no free-text field, and authored dialogue completes the call. With an approved loaded chat model, Forge reports `ai-assisted` mode; verify the optional text field, the station and tow topic, and history. Simulate a timeout and a mid-turn loss. Authored choices still work, and no game state is invented. | Startup and live `ai-assisted` delivery verified. The first live question returned `ai-unavailable`; authored fallback worked. The corrected selector passed against the loaded model, and a typed in-game tow question on the fresh account returned an `ai-assisted` reply. |

Use focused Forge Node tests and served contract validation, Nova Vitest
and Angular build, then deterministic Playwright scenarios and the unmocked
J6 run. Record commands, results and remaining gaps before marking complete.

### J8 live authored-only validation — 2026-12-26

- The owner stopped LM Studio and restarted Forge. A fresh Socket.IO
  `welcome` and Nova's active socket both reported `authored-only`.
- On the existing completed qa3 fleet, Valentina called Jax. The call
  displayed the portrait and authored choices without a question field.
  Repairs returned the authored station guidance; Goodbye ended the call
  with the final line and one hung-up log entry. This redial did not test
  a new first-call mission completion.
- The owner then ran LM Studio with no loaded chat model and restarted Forge.
  The model listing showed no loaded LLM instances, and a fresh `welcome`
  reported `authored-only`. On the same completed fleet, Valentina redialed:
  no question field appeared, the authored tow response worked, Goodbye
  ended the call, and the log showed it as hung up. This was also a redial,
  not a new first-call mission completion.
- After the owner reloaded `qwen_qwen3.5-9b` and restarted Forge, the model
  listing showed one loaded instance, a fresh `welcome` reported
  `ai-assisted`, and the question field returned on Valentina's redial. The
  first typed station question showed "Typed questions are unavailable right
  now". The authored repairs choice still worked, naming Earth Orbital Market.
  Repeating the typed question produced a station reply; Goodbye ended the
  call and the log showed it as hung up.
- Forge traced the first failure to the newly loaded model's cold request:
  LM Studio logged the first chat request at 11:39:05 and a client disconnect
  at 11:39:08 while processing the prompt. Forge uses a three-second timeout;
  that timeout is the strong inference, not confirmed by the Forge console.
  LM Studio logged the retry returning `careful` in 1.99 seconds, which
  Forge maps to the observed AI-assisted "No rush." prefix. Forge did not
  inspect stored mode. The cause of the slow cold processing was not proven.
- Forge added a bounded background warm-up after startup when the startup
  probe enables `ai-assisted`. It uses a fixed prompt without player or world
  data, logs its outcome, times out after 30 seconds, and is cancelled on
  shutdown. It does not change the welcome mode or the three-second live
  question deadline; authored fallback remains available. A model loaded
  after startup is not detected until Forge restarts. Forge reported 87/87
  tests passing for
  `node --test --test-concurrency=1 test\server.test.js test\communications.test.js`,
  plus ESLint, typecheck and `git diff --check`. The owner reported a warm-up
  completion log of 892 ms after restart; a fresh welcome reported
  `ai-assisted`. Valentina's first typed station question after this restart
  returned the AI-assisted "No rush." station reply without an unavailable
  notice; Goodbye ended the call and the log showed it as hung up. This
  successful run does not establish a reproduction of the earlier cold
  delay.
- After targeted Prettier on the three warm-up files, Forge reran
  `node --test --test-concurrency=1 test\server.test.js test\communications.test.js`
  (87/87 passed), ESLint on those files, typecheck, Prettier check on those
  files and `test\communications.test.js`, and `git diff --check`; all
  passed. The three warm-up files were not Prettier-clean at HEAD, so
  formatting also rewrapped existing lines.
- In a live loss check, the owner reported stopping LM Studio while a typed
  tow question was pending; its endpoint was subsequently unreachable. Nova
  showed the unavailable notice and retained the prior line and choices.
  The authored tow choice then returned its guidance, and Goodbye ended the
  call with a hung-up log entry. The interruption's exact timing relative
  to the LM Studio request was not independently verified. Timeout has
  automated test-double coverage but has not been deliberately reproduced
  live; the owner accepted that coverage for wrap-up.

### Live closeout — 2026-12-26

- **Focused automation:** Forge's
  `node --test --test-concurrency=1 test\communications.test.js` passed
  18/18 with doubles, including account isolation, distant assignment, range
  loss and separate memories. Six focused persistence and mission tests also
  passed. The served OpenAPI validated with 64 paths and 162 documents.
  Nova reported 136/136 focused Vitest tests, typecheck, Angular build and
  35/35 mocked browser tests after the character-switch fix.
- **Forge wrap-up:** After targeted Prettier on
  `test\communications.test.js`, the same Node command passed 18/18;
  ESLint, Prettier check and `tsc --noEmit -p tsconfig.checkjs.json` passed.
  The committed test file was not Prettier-clean; formatting also rewrapped
  earlier lines, so its diff includes more than the added tests.
- **Nova wrap-up:** After targeted Prettier on the five changed TypeScript
  files, `npm run test:spec -- src/app/page/character/character-list.vitest.ts src/app/services/encounter.service.vitest.ts src/app/services/npc-call.service.vitest.ts src/app/services/mission-navigation/mission-navigation.service.vitest.ts src/app/page/game/contacts.vitest.ts src/app/page/game/game-join.vitest.ts src/app/services/session.service.vitest.ts src/app/page/game/calls-panel.vitest.ts`
  passed 136/136. `npm run typecheck`, `npm run build`, ESLint and Prettier
  check passed. The 35 mocked browser tests ran before formatting, not after.
  Prettier also rewrapped existing code in the five files.
- **Owner + Orion:** The owner signed in on the running Nova and Forge
  servers. On fresh account X, Valentina Rojas found one unidentified
  Mining Skiff (`759bc2be…` encounter and ship suffix), 10.640019 km away.
  The offset from the first Pod was `(-9, 1.4, 5.5)` km. The broadcast
  was null and `saved` false before scanning. Dismiss and reopen showed
  all four approved fields. Add saved `npc-jax` before First Target.
  Sol's ship group and the Viewer's visible ships matched the exterior ID;
  Viewer and exterior positions matched. The Sol row was not the active ship.
- **J4:** Without rescanning, second pilot Orion Delta saw the same encounter
  and one saved Jax, 788,652,910.242 km away. Target Iron, drone launch and
  the one-minute kit print left `first-target-required`. After Fully Repair
  Ship, Forge acknowledged the ship save before mission completion and
  assigned the `call` objective to Delta. Contacts disabled both ineligible
  calls; dialing via Nova's call service confirmed `out-of-range` for Delta
  and `wrong-speaker` for Valentina. Neither added a log row.
- **Controlled setup:** With owner approval, Orion used Nova's flight
  persistence service and the published `ship-upsert` to place only Delta's
  disposable Pod 599,584.83 km from the original encounter, then rejoined.
  A spatial change revokes navigation placement certification. This proves
  the range gate, **not** that a starter Pod can travel from its distant
  spawn. No mission, encounter or dialogue state was injected.
- **J4/J5:** Cancelling while connecting left The Local Hub locked and side
  missions available. Redial `9de17cc7…` answered with the approved greeting.
  Before any reply, Forge listed one completed Jax mission and M-01 available.
  Repairs took 4.029 s from pending to delivery, including polling. With tow
  pending at revision 4, normal **W** flight crossed the limit. Forge reported
  599,585.05 km and `out-of-range` at revision 5. The portrait was grayscale,
  the overlay and log said **Disconnected**, choices were empty and no late
  line arrived. **S** returned to range without reviving the call.
- **J7:** Delta's new call at 599,584.65 km recalled repairs, not the
  interrupted tow. Valentina then heard the exact first greeting, discussed
  a tow and on redial heard “Still weighing up that tow? Take your time.”
  The shared log showed five rows: Delta cancelled, disconnected and hung
  up; Valentina hung up twice. The completed assignment stayed with Delta.
- **J1/J3:** The owner registered fresh account Y. Its first pilot Nova Echo
  saw one different unidentified encounter (`9911f264…` encounter and ship
  suffix), 10.640019 km from its first Pod, with no broadcast or saved contact.
  Its Contacts list was empty although X had saved Jax. Scanning identified
  the same `npc-jax`; rejoining preserved Y's encounter, ship, identification
  and unsaved state. This rejoin was not a Forge restart or seed rerun.
- **Character switch:** Before the fix, the new character was briefly paired
  with the previous character's ship in encounter and call-log requests.
  Nova clears that ship before switching characters. After reloading, Orion's
  live A→B→A retest observed only matching character/ship pairs for both
  request types. Routing directly through the splash during this test also
  logged a shared-canvas error; that separate rendering issue was not fixed.

### Verification log — 2026-12-22

- Orion: 541/541 Vitest tests passed across 27 focused Nova files for
  inventory, discovery, scan persistence, scenes, missions and socket state.
  This selection supersedes the overlapping 512- and 53-test runs. Nova
  reported `npm run typecheck:app` and `npm run build` passed for the call UI.
  Nova then fixed the Contacts fixtures. `npm run typecheck` passed app,
  unit and browser targets, and `npm run build` passed after the bust fix.
- Nova: `npm run test:spec` passed 207/207 across 12 files: Contacts,
  contact service, Message Center, NPC call service, call log, Calls panel,
  dock, bust adapter, character setup/list/profile and socket correlation.
  Orion reran the adapter subset (9/9). `npx playwright test` passed 49/49
  including setup, character add/list/edit/profile, Contacts and
  [Contacts calls](../e2e/tests/character-contacts-calls.spec.ts) with mocked
  sockets. These selections overlap other runs; do not sum the counts.
- `npx playwright test cold-boot-asteroid-parity.spec.ts ship-exterior-test-utils.spec.ts ship-exterior-hangar-resume.spec.ts first-target-full-mission-flow.spec.ts --project=chromium --no-deps --reporter=line --output=test-results-orion --max-failures=2 --workers=1`
  passed 16/16 with mocked sockets and no skips. The [cross-panel test](../e2e/tests/ship-exterior-test-utils.spec.ts)
  closes the board to scan, saves with Contacts open, then dials with the
  board visible. The [repair test](../e2e/tests/first-target-full-mission-flow.spec.ts)
  checks that the new objective appears after confirmed completion.
- Forge reported 189/189 focused offline Node tests, 7/7 Python packaging
  tests, `npm run typecheck` and startup preflight passed. Validated 64
  served paths and 53 examples. Model failure and timeout used test doubles.
  After clarifying the served contract, `node --test test\communications.test.js`
  passed 10/10, including the three in-range deadlines above (overlapping
  selection, not an additional ten tests).
- **Offline verification:** `solid-train\.cache\seed-staging\seed-package-v1.0.5.zip`,
  SHA-256 `6d81512f6fadcce25d124058e9a8aeb50d48f0f1821006b4180f7c269d41466b`.
  Forge verified 14 components, one added captain and transponders for 14
  Sol Pod kits. The 5,147 Sol bodies and 12 unrelated components are unchanged.
  With `STELLAR_SEED_CANDIDATE` set to this archive, Forge reported
  `node --test --test-reporter=dot test\seed-mongo-repository.test.js` passed
  31/31, including full preflight against empty model doubles with zero writes.
  This was separate from the [development upgrade](../../solid-train/README.md#jax-first-call-upgrade).
- Owner installed 1.0.5. Forge logged
  `2026-12-22T22:18:16.962Z [seed] Package 1.0.5 applied successfully`.
  Orion then received HTTP 200 for the root, communications and bust OpenAPI
  documents. LM Studio still reported `qwen_qwen3.5-9b` loaded.
- Contract review closed: Forge documented that the dial locale is fixed for
  the call and added a focused test. `node --test test\communications.test.js`
  passed 11/11, and Orion confirmed the served `locale` description. The bust
  request schemas stayed strict. The call portrait request already complied;
  Nova corrected the shared adapter as recorded above.

### Live J6 — 2026-12-22, development seed 1.0.5

- The owner signed in. Orion created a separate test character on the existing
  account and joined Cold Boot. The Tier 1 Sensor Array and transponder were
  intact. The unidentified Mining Skiff was 10.640 km away. Scanning showed
  the approved broadcast and **Add to Contacts** confirmed the save.
- **Target Iron** initially required a prior scan. A real hover scan reached
  100%, then the button selected the Iron asteroid. The drone destroyed it.
  The one-minute print consumed one Iron and produced the Hull Patch Kit.
- **Before repair**, Contacts already enabled Video Call. Forge returned
  `callable: true`, `callReason: null` and listed `first-target` as completed
  and `jax-first-call` as active, while Nova still showed repair as step 4.
  Forge traced this to [launch progression](../../solid-train/src/handlers/launch-item-message-handler.js).
  Orion did not dial until **Fully Repair Ship** succeeded and all four
  steps were complete.
- **English:** Forge returned `connecting` then `answered`. Jax's first line
  matched the approved greeting exactly. The board switched The Local Hub
  from locked to available before any reply. Forge reported `jax-first-call`
  completed and `m-01` available. The authored repair reply named Mars
  Orbital Market and advised checking range.
- **Typed question:** no movement while typing. The tow question following
  repairs returned `pending` then `answered` with `ai-unavailable` after
  about 3.13 s end to end, not a measurement of model latency alone. The
  owner saw prompts in LM Studio. This does not establish a valid completion.
  The call stayed connected and the authored tow reply succeeded.
- **Dock and flight:** with Contacts open, the compact dock stayed connected
  while forward input changed the flight offset from 0 to 0.046 km. Return
  restored the same call and reply. Manual hang-up updated its existing log row.
- **Italian redial:** temporarily changing the browser language preference
  produced “Stai ancora pensando al traino? Prenditi il tuo tempo.” Restoring
  English before goodbye left the final line in Italian: “Vola con prudenza.
  Chiamami se hai bisogno.” Two unique answered calls ended as `hung-up`.
  The manual preference switch triggered Angular development-mode `NG0100`
  on the splitter title; this was not a test of the login language selector.
  No controlled Forge restart was performed.

### Corrections after J6

- Forge removed the launch handler's mission write and `missionProgression`
  response field. Repeated completion of an already finished First Target
  remains valid even after later damage. Existing assignments were not reset.
  Orion confirmed the served `repair-required` reason and saved-repair
  precondition. Forge reported 179/179 focused Node tests across 18 files,
  12/12 communications tests (overlapping), `npm run typecheck`, 64 served
  paths, 55 valid examples and zero startup preflight issues.
- Orion ran the [Socket.IO integration tests](../../solid-train/test/server.test.js)
  with in-memory state and temporary ports. The Cold Boot test still expected
  launch to complete First Target. Updated it to verify active status and
  no Jax or M-01 unlock. The mission test verifies a correlated rejection
  with no `mission`, successful repair and exactly one active Jax assignment.
  `node --test --test-timeout=20000 --test-name-pattern='mission-list integration|mission-upsert canonical request|cold-boot launch-item|mission add stores mission|ship-list-by-owner restores starter' --test-reporter=spec test\server.test.js`
  passed 6/6 after correction. Forge then required positive ownership
  evidence; missing, null, NPC and mismatched owners failed the
  [repair checks](../../solid-train/test/mission-upsert-message-handler.test.js).
  Forge reported 59/59 focused tests and typecheck passed. With that final
  gate in place, Orion ran `node --test --test-timeout=20000 --test-reporter=spec test\server.test.js`:
  **64/64 passed**, including the six above. No development database writes.
- LM Studio delivered responses, but `qwen_qwen3.5-9b` used all 16 tokens
  for reasoning and returned no answer (`finish_reason: length`). Forge
  set `reasoning_effort: 'none'` in the [tone selector](../../solid-train/src/model/jax-dialogue.js).
  With synthetic topics only, repairs to tow returned `direct` in 414 ms
  and tow to repairs returned `careful` in 179 ms through the selector.
  The three-second limit, 16-token cap, approved tones and authored fallback
  are unchanged. Orion confirmed a fresh `welcome` still reported `ai-assisted`.
- Orion replayed the typed tow question after a synthetic repairs turn through
  [Forge's call handler](../../solid-train/src/handlers/context/npc-calls.js)
  with in-memory call storage and the real local model. The generation poll
  returned `direct` in 259 ms. The next poll delivered one `ai-assisted` tow
  reply at revision 7, with three choices and no notice. This did not use a
  player account, the browser or MongoDB.
- Nova handles `repair-required` by reopening the repair step and showing a
  localized alert. It offers **Retry mission completion** only after Forge
  reports the ship intact; retrying sends no new ship save. Nova reported
  `npm run typecheck`, 210/210 focused Vitest tests across eight files and
  `npm run build` passed. The new browser test confirms rejection keeps
  repair active without a Jax objective. The retry then completes First
  Target with one ship save and one kit destroyed.
- The [menu cue test](../e2e/tests/first-target-fabrication-menu-cue.spec.ts)
  failed when the repair cue ran first in a fresh worker. The
  [shared joined-page fixture](../e2e/fixtures/joined-game-fixture.ts) reset
  the socket mock on an already joined page. This discarded a queued
  ship-list response, so asteroid seeding never started. The fixture now
  resets only when recovering. The [completed-mission resume fixture](../e2e/fixtures/login-after-first-target-completed-scenario.ts)
  used `installed`, which the items contract does not allow; it now uses
  `contained`. Nova reported 8/8 repeated cue runs and 35 related browser
  tests passed, plus typecheck, build and the partition check. Orion reran
  the cue, full-flow and resume specs (10/10), then the cue spec four
  times (9/9 including setup).

### Fresh-account retest and controlled restarts

Times are UTC on 23 December 2026 (22 December locally).

- The owner created player `qagwaai2` with character Emre Demir. Debug
  **Target Iron** ran a real Forge scan. Launching the drone and printing
  the kit left First Target active and the Jax call locked. Forge accepted
  First Target only after the saved repair. Jax was assigned once and one
  repair kit was destroyed.
- Call 1 (`1690ae9d…`) was answered at 00:31:20 with the 1024 × 1024
  portrait and exact greeting. M-01 became available. A typed tow question
  returned an `ai-assisted` reply at turn revision 5 with no fallback.
- **First restart** (Forge down at about 00:33:02): Forge logged
  `[seed] Package 1.0.5 is current`. Without a page reload or a new login,
  call 1 stayed connected and the question box returned. An authored
  repairs reply arrived at revision 7 and named Earth Orbital Market. That
  station was not checked against the chart for this start position.
  Hanging up changed the same log row to **Hung up**. **Call again** added
  exactly one row, and Jax greeted with “Good to hear you again. Did you
  find a place for repairs?” MongoDB still held each of the five missions
  once, and `firstCall.callId` was unchanged.
- **Defect:** after the reconnect (00:33:09) and when call 2 was answered
  (00:39:46), Nova logged `[encounter] Failed to refresh first call objective.`
  The HUD replaced “Jax answered. The Local Hub is now unlocked.” with the
  generic completion message. A read-only `list-missions` sent from the page
  returned `Character is not in player list`. After the restart, the session
  guard reloaded the player but not the character list that most game
  handlers read. Communications handlers read MongoDB directly and kept
  working. The defect predates this feature.
- **Fix:** Forge's [session loader](../../solid-train/src/handlers/context/persistence-bridge.js)
  now loads the saved character list once when it is missing. It never
  replaces a cached list. A player with no characters gets an empty list,
  so there are no repeated reads. A [restart regression test](../../solid-train/test/communications.test.js)
  covers an unknown player, a bad session key, `list-missions` and a guarded
  mission update. Forge reported 186/186 focused Node tests across 23 files;
  typecheck and ESLint passed. Orion ran
  `node --test --test-timeout=20000 --test-reporter=spec test\server.test.js`:
  64/64 passed.
- **Poll logging:** the contract requires a poll every 500 ms during a call,
  and each poll wrote a debug line. The [socket registry](../../solid-train/src/handlers/socket-handler-registry.js)
  now logs successful poll responses at `trace`. Dial, reply, hang-up and
  failed polls stay at `debug`. Forge reported 25/25 tests.
- **Second restart** (Forge down at about 00:45:26) loaded both changes.
  The owner confirmed `[seed] Package 1.0.5 is current` and no poll lines at
  debug level. Without a new login, the HUD again showed “Jax answered. The
  Local Hub is now unlocked.” `list-missions` returned five missions and
  `firstCall.objective` `completed`, and no new warning appeared. Call 2
  stayed connected and its `lastSeen` kept advancing. After hang-up at
  00:47, the log showed two rows, both **Hung up**. MongoDB held two
  hung-up calls, four turns with no duplicate revision, and unchanged
  missions.
- **Not changed:** Nova does not retry a failed objective refresh; the
  owner chose the Forge fix only. Forge noted other cache behavior that
  predates this feature. After a restart, game participants stay empty
  until the next join, and the stored socket ID may be stale. No request
  gate depends on either. The cached character list is a snapshot from the
  first load.

### Which station was nearest during J6?

**Mars Orbital Market** (`sol-mars-orbit`, market name **Ares Orbital
Shipyard**) was nearest to the test Pod when Jax answered. This does not
make “Mars Station” a market ID. The home port is fixed broadcast text;
[Jax's chart lookup](../../solid-train/src/handlers/context/npc-calls.js)
uses the speaking ship's position and the station's site name.

Orion compared the Pod's pre-flight coordinates `(107343012.57, -478925736.46, 0)`
km against all 10 stations in the verified 1.0.5 Sol data. The other four
markets were free-floating, not stations. Replaying Forge's
[host-relative station projection](../../solid-train/src/handlers/context/orbital-math.js)
and [distance calculation](../../solid-train/src/handlers/context/fleet-encounters.js)
matched the packaged station snapshots to six decimal places in km.

| Closest stations at that position | Distance (km) | Distance (AU) |
| --------------------------------- | ------------: | ------------: |
| Mars Orbital Market               |   487,486,248 |      3.258644 |
| Mercury Orbital Market            |   489,938,821 |      3.275039 |
| Venus Orbital Market              |   562,180,605 |      3.757945 |

Mars led Mercury by about 2.45 million km. This checks the in-game chart
at the observed position, not real-time astronomical positions, available
repair services or a feasible route. It exceeds the 0.5 AU starter fallback.
