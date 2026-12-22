# Message Center and Contacts: feature requirements and progress

**2026-12-22 | Message Center foundation implemented and live-smoke tested**

## Expanded vision and today's scope

The Message Center is the active character's home for Contacts, asynchronous
messages, voice and video calls, and relay information. Communication is
constrained by the speed of light: short-latency conversations may support
calls, while other situations may need asynchronous messages and relays.
The mechanics, thresholds, delivery guarantees and relay rules are not yet
specified.

The owner selected **Message Center** for the left-menu entry and **Overview**
as its landing section. Today's Nova-only foundation includes Overview,
Contacts, Inbox, Sent, Calls and Relays. Contacts remains backed by the
existing Forge contract. All other sections must be clearly marked as not
yet available; they must not present simulated messages, calls, relay state or
delay estimates as real. No Forge changes are planned for this foundation.

### Foundation progress

- [x] **Owner, 2026-12-22:** Selected the Message Center navigation, Overview
      landing page and the five feature sections listed above.
- [x] **Nova, 2026-12-22:** Implemented the frontend foundation, retaining
      the existing Contacts consumer and marking communication features as
      forthcoming. Reported Angular build, typecheck, scoped lint and mocked
      Playwright **6/6** passing.
- [x] **Orion, 2026-12-22:** Independently ran the focused Message Center,
      Contacts, service and menu Vitest files: **56/56 passed**.
- [x] **Nova, 2026-12-22:** The four served Contacts contract artifacts still
      match the accepted fingerprints. Consumer review and **39/39** offline
      schema assertions passed; this does not prove live backend behavior.
- [x] **Nova, 2026-12-22:** Live unmocked smoke test passed for Overview,
      all four forthcoming sections, the two saved Contacts and Back to game.
      The primary scene and right mission-board outlet remained intact.
      The live test had no fragment and used English and one character;
      other characters/accounts, reconnect and NPC lifecycle remain open.
- [x] **Owner, 2026-12-22:** Removed the Back to game control from Message
      Center and Contacts to match the other left-hand pages. Use the existing
      rail to navigate to another left-hand page.
- [ ] **Orion + Forge + Nova:** Later define authoritative message and call
      contracts, relay behavior and communication delay before implementing
      those features.

### Handoff: Jax's training conversation

The next feature is a conversation with Jax after the player repairs the
scavenger pod. Jax will guide the player through keyboard controls and other
gameplay training. The owner wants to explore a phone or video call, including
whether the player calls Jax or receives a call. The exact place relative to
the end of Cold Boot, training exercises, mission progression, call direction
and voice/video experience still need decisions.

Jax is not seeded and has no NPC bust. The current contract supports Contacts
reads, not introductions, calls or conversations; agree the necessary Forge
contract before implementing their consumers. Preserve the existing
first-character introduction decision unless the owner changes it. The game
must remain playable with AI disabled. Message transport, relay and delay
rules are future decisions, not behavior implemented by this foundation.

Nova and Forge both have uncommitted changes. The two approved temporary
Contacts fixtures remain in the development database; do not remove them
without separate owner approval. Complete C1-C9 validation remains open,
including live cross-character/account, reconnect and NPC lifecycle checks.

The sections below retain the original Contacts milestone and its history;
its standalone Contacts navigation is superseded by Message Center navigation.

Contacts is the active character's address book. It answers **Who do I know?**
rather than **What can my ship detect?** In the first milestone a player can
open Contacts and see the NPCs that character knows. A new character with no
introductions has a valid empty list.

## Scope decisions

| Stage               | Player outcome                                                                   | Boundary                                                                                                        |
| ------------------- | -------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| M1: NPC list        | Open Contacts, leave, return and see the same character's saved NPCs.            | Read-only. No calls, onboarding changes, manual adds, trading or other player characters.                       |
| Later: introduction | Only the account's first character meets Jax and gains him as a contact.         | One automatic introduction, not a general discovery system. The precise timing around Cold Boot is undecided.   |
| Later: call         | Talk with Jax for post-repair training.                                          | Incoming versus outgoing, voice versus video, mission progression and the call experience remain to be decided. |
| Backlog             | Meet more people, get news, market information and support, and trade inventory. | Player-to-player rules, discovery mechanics and exchange rules are undecided.                                   |

No backward compatibility or backfill is required. Use fresh test accounts and
characters. This is not authorization to reset existing data.

## M1 delivery tracker

Orion maintains this checklist. Check an item only after recording its
evidence (date, change or test result). Planning checks are not shipped work.

- [x] **Orion, 2026-12-21:** Confirmed list-only scope, first-character
      rule and call direction with the owner. Reviewed Forge's AI research.
- [x] **Nova, 2026-12-21:** Identified existing menu, route and character
      lifecycle patterns. See the integration notes below.
- [x] **Forge, 2026-12-21:** Checked the live contract and seed package.
      The contact-list operation and Jax seed are both missing.
- [x] **Owner, 2026-12-21:** Provisionally accepted M1; details remain open.
- [x] **Forge + Nova, 2026-12-21:** Independently reviewed the served contract
      and consumer patterns. Both confirmed the contact-list contract is absent.
- [x] **Owner, 2026-12-21:** Selected ownership-based access, searchable
      pagination, alphabetical ordering, manual refresh and unavailable
      entries. Use code and estimated workload to inform the new development
      database design.
- [x] **Forge + Nova, 2026-12-21:** Reviewed existing star-system search and
      paging. See findings and remaining decisions below.
- [x] **Nova, 2026-12-21:** Prepared the consumer contract review checklist;
      Orion passed it to Forge while the draft is being prepared.
- [x] **Nova, 2026-12-21:** Reviewed the served draft against the checklist.
      Reported three blocking contract gaps, listed below.
- [x] **Forge, 2026-12-21:** Corrected the three reported gaps and added
      focused schema regression tests.
- [x] **Nova, 2026-12-21:** Rechecked the original corrections; all three
      passed, but identified the failure-path and request-schema gaps below.
- [x] **Forge, 2026-12-21:** Corrected the failure-path and request-schema
      gaps; Orion reran the focused tests successfully.
- [x] **Nova, 2026-12-21:** Rechecked the corrected served contract:
      91 read-only assertions passed, including the earlier failure cases.
- [x] **Owner, 2026-12-21:** Selected refresh-based recovery for page shifts,
      the latest authoritative name for unavailable contacts, and a read-heavy
      workload with relatively rare introductions and renames.
- [x] **Forge, 2026-12-21:** Published a draft Contacts contract in the served
      OpenAPI. Root SHA-256 prefix `FEFEDC05A5AB532A`; Contact module prefix
      `008F5593AD89B801` after review corrections. Both served files and both
      request/response schemas matched the Forge worktree. At that point the
      handler had not yet been implemented.
- [x] **Orion + Nova, 2026-12-21:** Accepted the served contract for M1
      integration at the fingerprints above. Runtime behavior still needs tests.
- [x] **Forge, 2026-12-21:** Investigated persistence and existing NPC
      lifecycle paths; see the design gate below. No schema selected.
- [x] **Owner, 2026-12-21:** Normal game/content changes retain NPC identity
      and latest name as history; retirement mechanics are outside M1.
- [x] **Forge, 2026-12-21:** Implemented relationship persistence, authorized
      reads, retained names and seed-rename propagation. Focused unit tests
      cover empty/populated lists, isolation, duplicate prevention and errors;
      concurrent writes and live rename/removal remain outside verified scope.
- [x] **Nova, 2026-12-21:** Implemented menu, page, locales and state handling.
      Reported Angular build and typecheck passing, and mocked Playwright
      **4/4** passing. Orion independently reran the focused Vitest command
      below: **67/67 passed**. Live integration remains open.
- [ ] **Orion:** Verify C1-C9 across both repos, including a live check with
      fresh characters on Nova and Forge. Record evidence before closing M1.
- [x] **Nova, 2026-12-21:** With the owner's logged-in character, the live
      unmocked empty list loaded; refresh and reopen succeeded, and the
      primary ship scene remained intact. No right outlet or fragment was
      present, so those live cases remain unverified.
- [x] **Forge, 2026-12-21:** With separate owner approval, added and verified
      two temporary relationships for the active character: Elias Fujimoto
      and Sal Rosenwood. No other documents were changed. Removing these
      fixtures requires separate approval.
- [x] **Nova, 2026-12-21:** Live unmocked populated list displayed both
      available contacts in order. Case/whitespace search, literal `.*`
      no-match, clearing search, refresh and close/reopen passed; the primary
      ship scene remained present. These checks cover same-session behavior.
- [x] **Nova, 2026-12-21:** After normal UI sign-out and owner-operated
      sign-in, the same character's live Contacts list again showed both
      available fixtures once each. The primary scene and existing right
      mission-board outlet were preserved. Other characters/accounts,
      reconnect, backend restart and NPC lifecycle remain unverified live.

Orion coordinates future contract changes before either side diverges.

### Forge contract gate

The [served OpenAPI](http://localhost:3000/openapi.yaml) is the only messaging
authority. The initial 2026-12-21 planning snapshot (API 4.0.0, root SHA-256
prefix `37C2260B31699BF7`) did not contain Contacts. Forge has since added a
[draft Contacts operation](http://localhost:3000/openapi/contact/openapi.yaml);
Nova's consumer review passed for M1 integration.

The [game contract](http://localhost:3000/openapi/game/openapi.yaml) identifies
the joined character. The [bust contract](http://localhost:3000/openapi/bust/openapi.yaml)
can retrieve a portrait for an already known NPC. Neither lists whom a
character knows. Nearby encounters and NPC ship ownership are not introductions.
The [generic broadcast](http://localhost:3000/openapi/realtime/openapi.yaml)
is not an NPC call. No introduction or directed conversation is documented.

**Draft validation, 2026-12-21:** Forge reports its Swagger validation and
AJV request/success/failure schema checks passed. Orion independently confirmed
that the served root, Contact module and request/response schemas match the
worktree and return HTTP 200. Orion reran
`node --test test\credit-ledger-contract.test.js test\list-paging.test.js test\solar-system-list-message-handler.test.js`
in Forge: **21/21 passed**. These are existing precedent tests, not evidence
that a Contacts handler or persistence works. Orion's direct local
`swagger-cli` attempt could not run because it is not installed locally;
Forge reports passing with `npx --yes @apidevtools/swagger-cli validate api/openapi.yaml`.

**Consumer review, 2026-12-21:** Nova confirmed the owner-selected behaviors
are described, but found three gaps that block sign-off: the ordering locale
and exact case conversion are unspecified; the response schema permits invalid
correlation IDs and request identities on success; and the contact-name schema
accepts whitespace-only names. Forge corrected the draft and added
`test\contact-list-contract.test.js`; Orion independently ran
`node --test test\contact-list-contract.test.js`: **5/5 passed**.
Nova's subsequent recheck passed the three original corrections but found
that a global nonblank response character ID also rejects a malformed-request
failure with no character ID. It also found that the request schema accepts a
whitespace-only identity container despite the documented nonblank rule.
Forge corrected both and added regression cases; Orion reran
`node --test test\contact-list-contract.test.js`: **5/5 passed**. Nova then
reported **91/91 read-only assertions passed** on the corrected served files.
Equality between the request's character ID and identity container must also
be checked by the eventual server handler; the schema tests do not prove
that runtime validation exists.

Before Nova binds the page, Forge must document how to:

1. Request the authenticated, joined character's saved NPC contacts and
   reject unauthorized access.
2. Identify each NPC consistently and display its name, without exposing
   private NPC state. Distinguish a successful empty collection from a failure.
3. Associate a result or error with the correct request and character so a
   retry or character switch cannot display stale data.

These are behavioral requirements, not event names or payload definitions.
Calls, introductions and trading do not need contracts to ship the list.

**Discovery proposal, not an approved contract:** Both reviews recommend one
character-scoped Socket.IO read with a unique correlation ID, character identity,
stable NPC ID and name, an empty success for no contacts and typed failures.
Forge identified the
[credit-ledger contract](http://localhost:3000/openapi/ledger/openapi.yaml)
as a useful precedent. Unknown and unowned characters should be
indistinguishable. Test fixtures can populate relationships without exposing
a public add-contact operation. The initial unpaged-list proposal is
superseded by the owner's searchable, paged list decision.

**Owner decisions, 2026-12-21:**

- An authenticated player may read contacts for any character that player
  owns; a current game join is not an authorization prerequisite. For M1,
  the page shows the active character only; use the existing character switch
  flow. Players will eventually direct multiple characters and see all their
  characters in a game.
- Do not assume a hard contact limit. Support search and paging, informed by
  the existing star-system experience and contract.
- Alphabetize by displayed name. Load when the page opens and offer manual
  refresh. Retain the relationship and show its last known name marked
  unavailable if the NPC record is missing; a rename should update the
  displayed name. How that name snapshot is maintained is a design task.
- Target the existing development environment. Use codebase access patterns
  and estimated usage to inform storage; do not make unsupported assumptions
  about workload or make database changes without authorization.

**Star-system findings, 2026-12-21:** The
[Viewer](../src/app/page/game/viewer.ts) uses debounced server-side search
and Load more. Forge's
[star-system search](../../solid-train/src/model/solar-system-search.js)
uses case-insensitive, accent-preserving literal search and deterministic
name/ID sorting. Its paged responses include `total`, `offset`, `limit` and
`hasMore`. Nova can request a smaller page than the backend default. These
are precedents, not a published Contacts contract.

Both agents propose searching the displayed name: the current name when the
NPC exists, or its last-known name when unavailable. The unavailable label is
localized separately. For equal names, use stable NPC IDs as a tie-breaker.
The response must let Nova distinguish an empty address book from an empty
search result, including after paging.

**Consistency decisions, 2026-12-21:** Ordinary offset pages may shift when
contacts change; a manual refresh restarts the list and recovers. The
unavailable name must be the latest authoritative name, even if the player
never saw a rename. Forge must explain how renames and subsequent deletion
preserve that guarantee; merely caching the last name seen on a Contacts read
is insufficient. Name lookup failures must not be mistaken for a confirmed
missing NPC. Assume reads are frequent and introductions and renames relatively
rare; verify the design against actual workload as the feature evolves.

### Forge persistence design gate

Forge's read-only investigation found that seed updates can rename an NPC,
but no supported NPC removal path was identified. The current authoritative
names live in the seed-managed
[NPC state](../../solid-train/src/db/service/npc-seed-state-service.js);
the separate bust record has no display name. Character deletion currently
removes the embedded character, so separate relationships need explicit
cleanup or another orphan-safe policy.

An unbounded embedded contacts array risks MongoDB document growth. Forge
implemented separately stored relationships and durable NPC-name retention;
the standalone and concurrency limitations are recorded below. Search requires
literal substring semantics; an ordinary prefix index must not be assumed to
optimize arbitrary substrings.

**Owner clarification, 2026-12-21:** An NPC may die or leave the game world
but remain part of its history. An NPC may also be temporarily unreachable or
refuse a call. Future in-system communication should consider
speed-of-light transmission delays and asynchronous messages. This is future
communication design, not an M1 calling or messaging implementation. Forge
and Orion must distinguish a retained historical identity, call reachability
and a genuinely missing NPC record; these are not interchangeable states.
For M1, defer gameplay reachability and deceased/away status; Contacts is an
address book only. The draft's unavailable marker is a missing-record
condition, not a call-reachability or death signal.
The owner agreed that normal game/content changes retain NPC identity and the
latest name, even after death or departure. Actual retirement mechanics are
deferred. Direct administrative database deletion is exceptional and may
require backup recovery; it is not an ordinary supported game operation.

**Implementation review, 2026-12-21:** Forge implemented a first backend
version and followed up on review findings. Orion independently reran the
focused Contacts, seed and paging tests after those changes: **21/21 passed**.
Forge previously demonstrated a write race; it has not been claimed fixed.

**Owner decision, 2026-12-21:** This is a small game with one Forge server.
Do not spend this session designing or addressing database write concurrency.
The owner accepts that limitation for now. Do not claim concurrent write
correctness; revisit it if future introduction/retirement work requires it.
Frontend request cancellation and stale-response protection remain in M1.

Standalone integration decisions and limitations:

- Forge added failure handling for invalid canonical NPC records.
- Forge removed the incompatible transactions. Existing operations must work
  on standalone MongoDB, including explicit non-concurrent failure handling.
- The declared unique index has auto-indexing disabled. With the owner's
  explicit approval, Orion confirmed the collection was empty, created
  `characterContact_unique_characterNpc` on `{characterId:1,npcId:1}`,
  and verified its unique, non-sparse, non-partial, visible metadata.
- With the owner's permission, Orion read topology and Contacts index metadata
  only: the running MongoDB is **standalone** and the `charactercontacts`
  collection did not yet exist at that time. The proposed multi-document
  transactions are unsupported there and would affect existing character
  deletion and NPC-owner writes, not just Contacts. The owner selected
  **standalone support**. Preserve
  existing behavior and the agreed single-operation Contacts behavior without
  requiring a replica set. No database changes were made.
- The current implementation loads and sorts all of a character's contacts
  in memory per request; its declared indexes do not provide paged search.

No further live database changes are authorized by this review. Forge will
surface any additional deployment decisions.

**Standalone verification, 2026-12-21:** Orion independently reran the
focused Contacts/seed/paging tests: **21/21 passed**. Existing NPC seeding,
seed repository, character deletion and Solar System NPC seed tests:
**57 passed, 1 skipped**. Forge reports no transaction requirement remains.
The proposed additional search/sort indexes are not used by the current
in-memory list handler and were not created.
After the owner restarted Forge, read-only metadata showed that
`charactercontacts` existed with only its default `_id` index. With the
owner's approval, Orion subsequently confirmed **0 documents** and created
and verified the unique character/NPC index. At that step, no documents
were added, changed or deleted, and no additional indexes or validator were
created. The two approved temporary relationships were added later.

Nova also reported a possible unrelated game-join contract mismatch:
[the frontend model](../src/app/model/game-join.ts) recognizes
`startup_not_verified`, while the served
[game-join response schema](http://localhost:3000/schemas/game-join-response.schema.json)
lists other failure reasons. Its context and impact need separate review;
do not silently change it as part of Contacts.

### Nova integration

Proposed placement: beside Character Profile in the
[guarded left menu](../src/app/component/guarded-left-menu.ts). Follow the
[authenticated left route pattern](../src/app/routed.routes.ts). Keep the
rail usable in pinned and collapsed modes. Match existing pre-join disabling;
opening Contacts must preserve the primary view, right panel, fragment and
active character, including during scanning.

Use the [joined character](../src/app/page/character/character-list.ts), not
the account or ship, as the list owner. [Switching characters](../src/app/page/game/logout.ts)
can retain the session. Test A -> B -> A explicitly, not just a full logout.

**Frontend validation, 2026-12-21:** Orion ran
`npm run test:spec -- src\app\services\contact.service.vitest.ts src\app\page\game\contacts.vitest.ts src\app\component\guarded-left-menu.vitest.ts src\app\page\game\viewer.vitest.ts`:
**67/67 passed**. Nova additionally reported `npm run typecheck`,
`npm run build`, scoped ESLint and mocked Contacts Playwright **4/4** passed.
These tests do not establish live socket behavior or Mongo persistence.

## M1 acceptance criteria

| ID  | Scenario                                                                             | Pass condition                                                                                                                                                                                                   |
| --- | ------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| C1  | Open Message Center from the in-game left menu, then open Contacts.                  | The active character is clear, Message Center and Contacts indicate their active states, and the player can use the rail to navigate to another page. Controls have accessible names and work by keyboard.       |
| C2  | Character A knows two NPCs.                                                          | Show each known NPC once by display name across the paged results. Do not list the global NPC population, nearby ships, scan results or another character's contacts. A portrait is not required.                |
| C3  | Switch from A to character B on the same account while A's request is still pending. | Clear A's list immediately. B has no contacts and sees an empty state. A late reply for A cannot populate B's page. Switching back restores A's list.                                                            |
| C4  | Refresh, reconnect or sign out and back in as A.                                     | The same saved relationships return from Forge without relying on browser storage. A different account cannot read A's list.                                                                                     |
| C5  | Load slowly, fail, then retry.                                                       | Loading, successful empty, populated and error states are distinct. A failed request offers recovery, never a fabricated list or a false empty result.                                                           |
| C6  | Use English and Italian.                                                             | Menu, heading, state messages and recovery controls are localized. Keep the NPC's identity consistent across locales.                                                                                            |
| C7  | Search and page through contacts.                                                    | Search and pagination operate on the character's saved contacts, not only the current page. Distinguish no contacts from no search matches. Results use stable alphabetical ordering, including duplicate names. |
| C8  | An NPC record is missing or renamed.                                                 | Keep the relationship. Show its last known name marked unavailable for a missing NPC; display the current name after a rename.                                                                                   |
| C9  | Reopen Contacts or use manual refresh.                                               | Load current data for the selected owned character; replace stale results and handle loading and errors explicitly.                                                                                              |

Use a **test fixture** with two known NPCs for A and none for B. This lets
both teams verify persistence and isolation before any production introduction
exists. A live empty list alone does not prove persistence. Do not hard-code
Jax in Nova or add a player-facing write operation just to populate M1.

## After M1: Jax

### Seed and portrait dependency

Forge found Elias Fujimoto and Sal Rosenwood, but no Jax, in the configured
`seed-package-v1.0.4.zip`. The current [NPC seed source](../../solid-train/src/model/solar-system-npc-seed.js)
and [seed validation](../../solid-train/src/db/service/seed-components-validation.js)
pair market owners with busts. **Jax has no NPC bust yet.** This affects
seeding as well as the eventual call screen, but does not block M1.

- [ ] **Orion + Forge:** Confirm Jax's role. The mission outline describes a
      miner. Unless he actually owns a market, support a non-market NPC rather
      than inventing market ownership. Decide whether the seed needs an
      approved bust at introduction or can support a missing portrait.
- [ ] **Art + Nova:** Obtain an approved Jax portrait for calls. A name or
      initials could stand in during UI prototyping but cannot satisfy seed
      validation. The [existing Jax ship](../src/app/scene/ship-exterior/ship-scene-context.ts)
      is not his character portrait.
- [ ] **Forge:** Seed one stable Jax identity and verify a fresh seed and
      repeat run. Seeding must not add him to everyone's address book.

### First-character introduction

Forge found no durable first-ever-character marker. [Character creation](../../solid-train/src/handlers/character-add-message-handler.js)
is a candidate for recording eligibility, not proof that the player saw Jax
or completed Cold Boot.

- [ ] **Orion + Forge:** Agree when the introduction occurs around Cold Boot
      and how Forge remembers which character was first. Entering
      [Cold Boot](../src/app/page/opening/cold-boot.ts) or seeing a roster of
      one is not proof of first-character eligibility. Decide how to handle
      interrupted onboarding or deletion of that character before implementation.
- [ ] **Nova + Forge:** Introduce Jax and automatically save the relationship
      for the eligible character. No search, invitation or acceptance step.
      A retry, refresh or resumed tutorial must not duplicate it. Later
      characters must not inherit it, even if they also play Cold Boot.
- [ ] **Verify:** Complete onboarding on a fresh account, reconnect and find
      Jax exactly once. Create a second character and verify no automatic Jax
      entry. Confirm a different new account gets its own first introduction.

### Training conversation

- [ ] **Orion + Forge:** Identify the repair milestone and decide when training
      begins relative to Cold Boot. Publish introduction and call behavior in
      OpenAPI before Nova integrates each interaction.
- [ ] **Orion + Nova:** Decide incoming versus outgoing call, voice versus
      video, the conversation flow, cancellation and unavailable-call behavior.
- [ ] **Forge + Nova:** Provide a complete authored training conversation with
      AI disabled. Optional AI can help interpret or phrase a response, not
      invent facts, expose private state, award progress or authorize trades.
      See [Forge's AI NPC research](../../solid-train/docs/ai-npc-2026-11-07.md).
- [ ] **Orion + mission design:** Agree what counts as completing training and
      how the next mission handles characters who never met Jax. Reconcile the
      new mission with the [existing mission outline](./Stellar%20Main%20and%20side%20missions.md)
      rather than assuming it replaces a listed mission.

## Deferred decisions

- Introductions by another caller or by visiting a station: who qualifies,
  when the contact is saved and whether the player chooses to accept.
- News, market intelligence and support: which facts an NPC knows, how
  current they are and what the NPC can disclose.
- Other player characters: one-way versus mutual contacts, consent,
  availability and communication rules.
- Buying, selling and bartering inventory: eligible parties and items,
  remote versus co-located exchange, explicit confirmation and settlement.
- Communication physics and gameplay: latency thresholds for voice/video,
  relay discovery and routing, availability, message storage, and delivery
  timing and failure semantics.
