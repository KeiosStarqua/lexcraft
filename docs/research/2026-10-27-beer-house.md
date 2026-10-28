# Lexcraft Beer House — Research & Implementation Brief

**Date:** 2026-10-27 (Asia/Saigon)  
**Audience:** Chút xíu / Lexcraft implementers  
**Product:** Lexcraft (customizable word board game; **not** Scrabble branding)  
**Live demo:** https://lexcraft.openfarmgroup.com  
**Repo (Acer):** `/home/keios/repos/opfa-games/lexcraft` (`main` @ `bc6cdad` plan + demo through `909ae78`)  
**Related plan:** `docs/plans/2026-10-27-multi-mode-rule-packs.md` (shared schema + packs: `lexcraft` | `crossword` | `scrabble-like`)

This brief validates Keios’s Beer House design against market comps, Vietnam/SEA venue habits, current Lexcraft constraints, and a cut Phase‑1 backlog. It is **not** legal advice and **not** marketing copy.

---

## 1. Executive recommendation

**Primary product goal for the first venue customer: (2) Customer engagement** — Lexcraft as an **in-venue interaction / dwell layer**, with word games as the delivery mechanism (Keios “Hướng B”).

| Goal | Verdict for first customer |
|---|---|
| (1) Game platform | Secondary. Strong tech moat (shared schema + packs), but comps that sell only “games on QR” compete on catalog breadth Lexcraft does not yet have. |
| **(2) Customer engagement** | **Primary.** Signature Beer House loop is *friends play → clear winner → agreed treat* (e.g. loser khao winner một ly bia). Venue pays for activity at the table, not for a Scrabble clone. |
| (3) Custom branded game system | Phase 3 / later. House Challenge, brand skin, multi-venue campaigns — after MVP proves start→complete. |

**Why (2), with guardrails:**

1. **What comps sell:** Rovia QR Fun, The QR Vault, Tablegame, CafeLobby, Buzztime, Gig Game all pitch *dwell, return scans, slow-night fill, table interaction* — not “we are a crossword engine.”
2. **Keios text:** “Lexcraft tạo ra lý do để khách tương tác… chứ không chỉ giết thời gian”; leans B if the venue pays for engagement; one venue ≠ market proof.
3. **Differentiation vs QR arcade trivia:** Beer House’s wedge is **structured PvP + voluntary social reward recording** on a serious word board — not drink-to-score, not casino bets.
4. **Keep A underneath:** Do not abandon the word platform. Presets sit **above** rule packs. Beer House is a *venue experience pack*; `scrabble-like` / `lexcraft` / `crossword` remain game packs. That preserves Hướng A as the long-term product while selling B to the first customer.

**Strategic fork answer for implementation:** Build Phase 1 as **engagement MVP** (QR → guest → short PvP → result → Friendly Bet reminder → start/complete metrics). Do **not** block Phase 1 on trivia/quiz catalog or multi-venue platform.

---

## 2. Competitive landscape

### 2.1 In-venue QR / phone entertainment (closest comps)

| Product | Model | Guest friction | What they sell the venue | URL |
|---|---|---|---|---|
| **Rovia QR Fun** | Web games/quizzes/daily challenge from a permanent venue QR; modules per venue; no POS replace | No app, no account | Engagement layer on existing table QR; campaigns/coupons optional | https://roviaqr.com/en/qr-fun |
| **The QR Vault** | Classic pass-and-play / vs-AI games inside venue QR | Nickname only | Fill dead time between rounds; toggle games; venue Hall of Fame | https://theqrvault.com/qr-code-games |
| **Tablegame** | QR → 20+ social multiplayer party games | No login/download | Joy / banter at the table | https://tablegame.io/ |
| **CafeLobby** | QR lobby + realtime multiplayer; analytics, coupons, geofence | No signup | Dwell time (+claims), waiting-area engagement (India/APAC) | https://cafelobby.com/ |
| **Buzztime** | Hosted + always-on trivia; optional leased tablets; ~$199+/mo | Phone or tablet | Midweek traffic, check size, national leaderboards | https://buzztime.com/ |
| **Gig Game** | Host-controlled trivia/bingo; table QR join | Phone browser | Slow-night covers, CRM opt-in, mid-game specials | https://www.giggamestudios.com/en/page/restaurants.html |
| **PubTrivia / Trivia Anywhere** | Hosted quiz nights, browser join | Often name-only | Recurring quiz night ops | https://pub-trivia.app/ · https://www.triviaanywhere.com/no-app-trivia |

**Pattern:** Winners in this category minimize friction (**scan → nickname → play in seconds**), give the venue a **control panel** (toggle modes, QR, light analytics), and measure **starts / completes / return scans** — not game purity.

**Implication for Lexcraft:** Beer House must change **defaults and flow** (short session, invite-first, reward-in-create-match, guest QR), not only skin colors. Pass-and-play-on-one-phone is a valid Phase‑1 path (QR Vault style); dual-phone rooms are the Keios story but are a **stack gap**.

### 2.2 Social drinking / “loser buys” adjacent

| Product | Relevance | URL |
|---|---|---|
| **Glug** | Multiplayer “worst player buys the round” — social treat, not wagered stakes | https://glug.beer/ |
| **RoundFair / DrinkSync** | Round-tracking / split bill; no game outcome | https://roundfair.support/ · App Store DrinkSync |
| **NightDare / party drink apps** | Age copy + “prompts suggest; you control drinking; skip anytime” patterns | https://nightdare.com/tos |

**Implication:** Record agreed social treat + winner; **never** process money, escrow drinks, or award points for consuming alcohol.

### 2.3 Positioning takeaway

- Lexcraft should **not** compete with Buzztime on trivia catalog or tablets in Phase 1.
- Lexcraft **can** compete as: *serious word PvP + venue preset + social challenge layer* for beer venues that already have phone-first QR habits.
- Sell to the owner as **engagement tool** (metric: start→complete rate); sell to guests as **fun duel with friends**.

---

## 3. Vietnam / SEA venue context (phone + QR)

Evidence (directional, cite before product claims):

- Vietnam F&B diners heavily use **bank transfer / QR** at outlets (~61.4% of respondents in a 2023 nationwide survey — Statista: https://www.statista.com/statistics/1361425/vietnam-leading-payment-methods-at-food-service-outlets/).
- Industry writeups for 2026 continue to treat **VietQR / MoMo / ZaloPay** as dominant in-venue rails (e.g. Loopin F&B payment mix research: https://loopin.one/en/research/vietnam-fnb-payment-mix-2026).
- Domestic restaurant ops content treats table/counter QR as default guest behavior; friction at payment/checkout loses guests (e.g. Tuổi Trẻ on QR checkout UX: https://beta20.tuoitre.vn/khi-giu-khach-bat-dau-tu-thao-tac-quet-qr-20250918180738167.htm).

**Product implications (Beer House):**

1. **QR + guest nickname is non-negotiable** — account/email before first play will kill conversion at a quán bia.
2. Phone browser PWA already matches habits; install prompt is optional, not required.
3. Keep Lexcraft **out of payment** for Friendly Bet (venue already has VietQR for bills).
4. UI copy + dictionary: **vi + en** already in demo — keep vi-first defaults for Beer House Vietnam pilots.
5. Wi‑Fi / mobile data: prefer offline-capable play for pass-and-play; any online room sync must degrade gracefully.

---

## 4. Legal / compliance notes (high level only — not advice)

Flag for counsel / venue ops; implementer defaults:

| Topic | Flag | Product default |
|---|---|---|
| **Age / alcohol (VN)** | Legal drinking age **18**; law prohibits coaxing/forcing others to drink alcohol; selling/supplying alcohol to under‑18s banned (Luật PCTH rượu bia 2019 summaries: https://thuvienphapluat.vn/chinh-sach-phap-luat-moi/vn/ho-tro-phap-luat/tu-van-phap-luat/54959/bao-nhieu-tuoi-moi-duoc-uong-ruou-bia). | Soft age affirmation on Beer House entry (≥18). Copy: rewards are **optional / voluntary**; skip / non‑alcoholic substitute always OK. |
| **Coercion** | “Ép buộc người khác uống” is explicitly banned behavior. | **No drink-to-score, no streak for drinking, no forced shot mechanics.** Reward text is player-agreed social treat, not a compulsion. |
| **Gambling / betting** | Licensed betting / casino play is tightly regulated (generally 21+ for licensed betting participants — e.g. govt betting business notes: https://en.baochinhphu.vn/regulations-on-betting-business-11128830.htm). | **Friendly Bet = social agreement record only.** No stakes in cash/crypto, no payouts, no house edge, no escrow. Prefer copy “thỏa thuận vui” over “cược”. |
| **House discounts / free drinks** | Venue promotions may have separate alcohol promo rules (esp. high‑ABV promo limits in VN law). | Phase 1: **no House Challenge discounts**. Phase 2+: venue configures text; Lexcraft does not “redeem” alcohol automatically. |
| **Data** | Guest nicknames + analytics. | Minimal PII; no account; clear “no personal data required” on QR landing (Rovia pattern). |

**Hard product rules (encode in schema + UI):**

- Lexcraft records `result` + `agreedRewardDescription`; it does **not** confirm fulfillment or move money.
- Alcohol-related rewards are never game scoring inputs.
- Default reward presets include non-drink options (“trà/nước”, “một món ăn nhẹ”).

---

## 5. Fit vs current Lexcraft (have / gap)

Baseline verified 2026-10-27 on Acer repo + live site + `docs/plans/2026-10-27-multi-mode-rule-packs.md`.

### 5.1 Have (reuse)

| Capability | Status |
|---|---|
| Offline PWA shell (Workbox), mobile-first | Live |
| Local **1–4** pass-and-play Lexcraft rules | Live `/play` |
| Player **display names** (optional; defaults filled) | `setup-schema` |
| Scores, winners, game-over screen | Live |
| Phaser board + hand-off between local players | Live |
| EN/VI dictionaries offline | Live |
| Board editor + Board JSON v1 + share links | Live |
| Deploy pipeline `./deploy.sh -y` → openfarmgroup | Live |
| **Planned:** shared schema + `RulePack` (`lexcraft`, `crossword`, `scrabble-like`) | Plan committed `bc6cdad`; **not implemented yet** |

### 5.2 Gaps for Beer House Phase 1

| Beer House need | Gap |
|---|---|
| Preset `beer-house` changing **experience defaults** (not only theme) | No preset / venue layer |
| QR deep link → venue landing | No `/v/:venueId` (or query) entry |
| Guest mode as first-class session | Names exist; no guest id, no account policy, no venue-scoped guest |
| Dual-phone “create room / invite” (Keios story) | **Online multiplayer explicitly out of demo + out of rule-packs plan §9** |
| Friendly / Friendly Bet reward in create-match | No reward model/UI |
| Result screen shows agreed treat | No challenge object |
| Venue owner config page | No admin; Settings is player-local |
| Metrics: QR scan, game start, game complete | No analytics events/backend |
| Short-session defaults (3–20 min target) | No pack session timers / “quick match” board sizes |
| Rematch / share results | Deferred (Phase 2) |
| Trivia / Word Duel / Quick Quiz | Not in stack; **defer** |

### 5.3 Architecture alignment

```
VenueConfig  →  selects Preset (beer-house)  →  enables PackIds + reward policy
RulePack     →  game rules only (lexcraft | crossword | scrabble-like)
Challenge    →  Friendly | FriendlyBet | (later HouseChallenge) — orthogonal to pack
```

Do **not** put “loser treats winner” inside `RulePack`. Keep packs pure; Beer House owns UX + challenge layer.

---

## 6. Phase 1 MVP scope (First Venue)

### 6.1 In scope

1. **`beer-house` preset** (config + entry UX defaults): PvP-first, 2 players default, short-session hints, reward step enabled, rematch/leaderboard flags present but can be UI-hidden until Phase 2.
2. **One complete adversarial game:** prefer **`scrabble-like` pack** once Unit C lands; until then ship Beer House flow on **existing Lexcraft pack** with a **smaller default board** (e.g. 11×11 or 13×13) to cut duration. Never brand as Scrabble.
3. **Venue QR landing:** `/v/{venueSlug}` (or `?venue=`) showing venue name, age note, “Chơi ngay”, optional table id.
4. **Guest nicknames** (2 players default) — no account.
5. **Play path Phase‑1A (ship first):** same-device pass-and-play (matches current engine). Copy: “Truyền máy cho bạn”.
6. **Friendly + Friendly Bet** in create-match: pick mode → optional free-text reward (presets: “Người thua mời người thắng 1 ly bia”, “1 trà/nước”, “Không phần thưởng”). Both players tap Agree (or single device confirms twice).
7. **Result screen:** scores + winner + reminder of agreed reward + “Chơi lại” (local rematch = new session same names/reward optional).
8. **Simple venue page:** static or password-gated `/venue/{slug}/admin` to edit display name, enabled packs, default reward presets, show QR image/URL. Phase 1 may be **JSON file + rebuild** if backend is not ready — but the **route and schema** must exist.
9. **Metrics (minimal):** client events `qr_open`, `match_create`, `match_start`, `match_complete` (+ `reward_mode`). Ship to console + optional beacon endpoint later; do not block MVP on dashboards.

### 6.2 Explicitly out of Phase 1

- Online rooms / WebSocket / matchmaking (Phase 1B spike only if Keios insists on dual-phone day‑1).
- House Challenge, discount codes, staff redemption.
- Trivia Battle, Quick Quiz, Word Duel (unless Word Duel is a thin wrapper over timed Lexcraft — still defer).
- Multi-venue platform, CRM, geofence, paid Buzztime-like hosting.
- Drink-to-score / BAC / forced shots.
- Payment or “confirm they bought the beer”.
- Accounts, email capture, leaderboards (Phase 2).
- Native apps.

### 6.3 Success metric (Keios)

Primary: **match start → complete rate** for QR sessions at the pilot venue.  
Secondary (observe only): rematch rate, players per session, reward_mode mix (friendly vs friendly_bet).  
Do **not** claim beer sales uplift without measured sales data.

---

## 7. Suggested config schema (TypeScript)

Illustrative, aligned with pluggable packs. Place under something like `src/core/venue/` + `src/presets/` (names TBD by implementers). **Not** production-locked.

```ts
/** Game rule packs — owned by core (see multi-mode plan). */
type PackId = 'lexcraft' | 'crossword' | 'scrabble-like'

type PresetCategory = 'bar' | 'cafe' | 'restaurant' | 'general'

type RewardMode = 'friendly' | 'friendly_bet' | 'house_challenge'

/** Orthogonal to RulePack — social/challenge layer. */
type ChallengeReward =
  | { mode: 'friendly' }
  | {
      mode: 'friendly_bet'
      description: string // free text; presets suggested in UI
      requiresPlayerAgreement: true
      // Lexcraft NEVER verifies fulfillment or moves money
    }
  | {
      mode: 'house_challenge' // Phase 2+
      description: string
      requiresVenueApproval: true
      kind: 'discount' | 'venue_item' | 'other'
    }

interface LexcraftPreset {
  id: string // 'beer-house'
  name: string
  category: PresetCategory
  experience: {
    defaultPlayerCount: number // 2
    playerModes: Array<'solo' | 'pvp' | 'group'>
    sessionDurationMinutes: { min: number; max: number } // targets for UX copy / board defaults
    access: { guest: true; accountRequired: false; qrEntry: true }
    social: {
      rematch: boolean // Phase 1: local replay OK; share/leaderboard Phase 2
      leaderboard: boolean
      shareResults: boolean
    }
    copy: {
      localeDefault: 'vi' | 'en'
      tagline?: string
      ageGateNote: string
      alcoholVoluntaryNote: string
    }
  }
  games: Array<{
    packId: PackId
    enabled: boolean
    defaultConfig?: unknown // pack.parseConfig input (board size, timers, …)
  }>
  rewards: {
    enabled: boolean
    allowedModes: RewardMode[] // Phase 1: ['friendly','friendly_bet']
    suggestedBetDescriptions: string[]
    forbidDrinkToScore: true
  }
}

interface VenueConfig {
  id: string
  slug: string
  displayName: string
  presetId: 'beer-house'
  branding?: { primaryColor?: string; logoUrl?: string } // skin only — not the preset
  enabledPackIds: PackId[]
  defaultRewardMode: RewardMode
  suggestedBetDescriptions: string[] // venue can override preset list
  tables?: Array<{ id: string; label: string }> // optional QR per table
  admin?: { pinHash?: string } // Phase 1 light gate; or omit and use static deploy
}

interface MatchChallenge {
  venueId: string
  presetId: string
  packId: PackId
  players: Array<{ guestId: string; name: string }>
  reward: ChallengeReward
  agreedAt?: string // ISO; set when all required consents collected
}

interface MatchResultEvent {
  type: 'match_complete'
  venueId: string
  packId: PackId
  scores: Array<{ guestId: string; name: string; score: number }>
  winnerGuestIds: string[]
  reward: ChallengeReward
  startedAt: string
  completedAt: string
}
```

**Beer House seed (Phase 1 defaults):**

```ts
const beerHousePreset: LexcraftPreset = {
  id: 'beer-house',
  name: 'Beer House — Friends & Drinks',
  category: 'bar',
  experience: {
    defaultPlayerCount: 2,
    playerModes: ['pvp', 'group'],
    sessionDurationMinutes: { min: 3, max: 20 },
    access: { guest: true, accountRequired: false, qrEntry: true },
    social: { rematch: true, leaderboard: false, shareResults: false },
    copy: {
      localeDefault: 'vi',
      tagline: 'Chơi một ván — người thắng được khao',
      ageGateNote: 'Dành cho khách từ 18 tuổi trở lên.',
      alcoholVoluntaryNote:
        'Phần thưởng liên quan đồ uống là thỏa thuận tự nguyện. Có thể bỏ qua hoặc chọn đồ không cồn. Lexcraft không ép uống và không tính điểm theo việc uống.',
    },
  },
  games: [
    {
      packId: 'scrabble-like', // fall back to 'lexcraft' until pack ships
      enabled: true,
      defaultConfig: { /* e.g. smaller board / shorter end conditions — pack-owned */ },
    },
    { packId: 'lexcraft', enabled: true },
    { packId: 'crossword', enabled: false }, // solo; not Beer House default
  ],
  rewards: {
    enabled: true,
    allowedModes: ['friendly', 'friendly_bet'],
    suggestedBetDescriptions: [
      'Người thua mời người thắng một ly bia',
      'Người thua mời người thắng một trà/nước',
      'Người thua mời người thắng một món ăn nhẹ',
    ],
    forbidDrinkToScore: true,
  },
}
```

---

## 8. Risks

### Product

- **Skin-only preset** → zero venue value. Mitigate: acceptance tests that Beer House changes default player count, shows reward step, and QR landing — not just CSS.
- **Scrabble duration / English skill barrier** at noisy bars. Mitigate: smaller board defaults; keep Lexcraft pack (count scoring, vi syllables) enabled; Phase 2 short modes.
- **One venue ≠ market.** Mitigate: instrument start/complete; decide go/no-go before Phase 3 platform spend.
- **Dual-phone expectation vs pass-and-play reality.** Mitigate: decide Open Q1 before coding; if Phase‑1A, set venue staff script (“một máy truyền tay”).

### Legal-ish / brand

- Friendly Bet misread as gambling. Mitigate: copy + no money rails + no house odds.
- Alcohol coercion optics. Mitigate: voluntary copy, non-drink presets, no drink mechanics in scoring.
- Trademark: never present Lexcraft as Scrabble; `scrabble-like` internal only (already in plan).

### Technical

- Rule-packs plan **excludes online multiplayer** — Beer House dual-phone needs a **new** thin sync layer (or stay local).
- Analytics needs *some* egress; PWA offline must queue events.
- Venue admin without backend → config-in-repo works for pilot #1 only.
- Phaser + noisy bar + alcohol → prioritize large tap targets, high contrast; live-test on phone at venue Wi‑Fi.

---

## 9. Implementation order for Chút xíu (checklist)

Do **not** invent a parallel plan file if standing rule is Kiro-plans-then-spawn; use this as the product brief Kiro/implementers execute against.

1. **Lock open questions** with Keios (section 10) — especially dual-phone vs pass-and-play for pilot day‑1.
2. **Land rule-packs Unit A** (shared schema + `RulePack`) from `docs/plans/2026-10-27-multi-mode-rule-packs.md` — Beer House depends on pack ids in setup URLs.
3. **Ship `scrabble-like` pack (Unit C)** *or* temporary Beer House defaults on Lexcraft with smaller board — pick one path; don’t wait for trivia.
4. **Add preset + venue types** (`LexcraftPreset`, `VenueConfig`, seed `beer-house` + one pilot venue JSON).
5. **QR landing route** `/v/:slug` — age note, guest nicknames, CTA into create-match.
6. **Create-match flow** — pack select (default from preset), Friendly / Friendly Bet, agreement, navigate to `/play` with challenge metadata in search/sessionStorage.
7. **Result screen enhancement** — show reward reminder; local rematch.
8. **Venue admin v0** — edit display name + reward presets + show QR URL (static OK for pilot).
9. **Telemetry hooks** — `qr_open` / `match_start` / `match_complete` (+ reward mode).
10. **Live UI test at mobile width** on real phones; redeploy with `./deploy.sh -y` after meaningful PWA changes.
11. **Pilot script for chủ quán** — where QR sits, how staff explain pass-and-play / rewards, what *not* to say (no “cược tiền”).
12. **Only then** spike Phase 1B dual-phone rooms **or** Phase 2 Word Duel / rematch share — based on complete-rate data.

---

## 10. Open questions (resolve before coding)

1. **Device model for pilot day‑1:** pass-and-play one phone (1A) vs must-have create-room dual phone (1B)? (1B implies backend/realtime out of current plan §9.)
2. **First pack at pilot:** wait for `scrabble-like`, or launch Beer House on Lexcraft with short board now?
3. **Venue config persistence:** committed JSON + redeploy for venue #1, or minimal Cloudflare Worker / KV admin?
4. **Age gate:** soft checkbox vs harder block; any venue liability copy from the customer?
5. **Default Friendly Bet preset text:** beer-first OK for this venue, or lead with non-alcohol options?
6. **Table-level QR** needed day‑1, or one venue QR?
7. **Who is paying / success criteria numerically?** (e.g. ≥40% complete rate over N sessions?)
8. **Brand name at venue:** “Lexcraft” vs venue white-label string on QR landing?
9. **VI copy ownership:** Keios / venue / implementer?
10. **Relation to Crossword pack:** keep disabled in Beer House Phase 1 (recommended)?

---

## 11. Sources

### Lexcraft / internal

- Live demo: https://lexcraft.openfarmgroup.com  
- Repo plan: `docs/plans/2026-10-27-multi-mode-rule-packs.md` (commit `bc6cdad`)  
- Product design lock: `DESIGN.md`, `README.md` (demo = offline PWA, local pass-and-play, no online multiplayer)

### Venue QR / engagement comps

- https://roviaqr.com/en/qr-fun  
- https://theqrvault.com/qr-code-games  
- https://tablegame.io/  
- https://cafelobby.com/  
- https://buzztime.com/  
- https://www.giggamestudios.com/en/page/restaurants.html  
- https://pub-trivia.app/  
- https://www.triviaanywhere.com/no-app-trivia  

### Social treat / drinking-game patterns

- https://glug.beer/  
- https://roundfair.support/  
- https://nightdare.com/tos  

### Vietnam QR / F&B habits

- https://www.statista.com/statistics/1361425/vietnam-leading-payment-methods-at-food-service-outlets/  
- https://loopin.one/en/research/vietnam-fnb-payment-mix-2026  
- https://beta20.tuoitre.vn/khi-giu-khach-bat-dau-tu-thao-tac-quet-qr-20250918180738167.htm  

### High-level legal references (not advice)

- https://thuvienphapluat.vn/chinh-sach-phap-luat-moi/vn/ho-tro-phap-luat/tu-van-phap-luat/54959/bao-nhieu-tuoi-moi-duoc-uong-ruou-bia  
- https://thuvienphapluat.vn/van-ban/The-thao-Y-te/Nghi-dinh-24-2020-ND-CP-huong-dan-Luat-phong-chong-tac-hai-cua-ruou-bia-425470.aspx  
- https://en.baochinhphu.vn/regulations-on-betting-business-11128830.htm  

---

*End of brief. Next: Keios answers §10 → Kiro/implementers execute checklist §9 against rule-packs plan.*
