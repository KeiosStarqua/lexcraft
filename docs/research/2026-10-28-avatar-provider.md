# Selfie avatar provider spike (LEXC-22, Unit V0)

**Date:** 2026-10-28 (Asia/Saigon)
**Plan:** `docs/plans/2026-10-28-beer-house-phase1.md`, Unit V0 (feeds V1 `account/avatar/`, V2 studio, DESIGN decisions Q4 and Q5)
**Scope:** research note only. No product code, no dependency change, no `DESIGN.md` edit.

## 1. Verdict

**GO, with gates.** Default provider is the **Gemini API, paid tier, model `gemini-nano-banana-2.1`**, called with plain `fetch` (no SDK), `store: false`, one 1K JPEG back. The server turns that JPEG into a **256 px WebP with Bun's built-in `Bun.Image`** (no dependency, no `RUN`, no native library to install). Stock avatars ship regardless, and `AVATAR_PROVIDER=off` is the kill switch.

This is GO to **build V1**. It is **not yet GO to switch the provider on in production**. Five gates (section 9) must pass first, because two things this spike could not do here: produce sample portraits, and measure latency (section 2).

| Item | Number | Basis |
|---|---|---|
| Cost per avatar (default) | **about US$0.036** (range 0.034 to 0.040) | list price 2026-10-28, computed in section 4 |
| Global cap `AVATAR_DAILY_CAP=150` | about US$5.4 to 6.0 per day | same |
| Latency p50 / p95 | **not measured**; budget 15 s / 40 s; vendor says about 4 s (Lite) to about 20 s (full Nano Banana 2) | section 5 |
| Provider output | 1024x1024 JPEG, tens to low hundreds of KB (not measured) | section 6 |
| Stored avatar | 256x256 WebP, **about 2.4 KB on a synthetic flat image; plan for 6 to 20 KB real, hard cap 64 KB** | measured on a synthetic image only, section 6 |
| Resize + encode time | 5 to 25 ms in `oven/bun:1.4.4-alpine`, read-only, 128 MiB | measured, x64 only |

Fallback order if a gate fails: Gemini `gemini-3.1-flash-image` once, then a second adapter (OpenAI `gpt-image-2`), then **stock avatars only** (V1 shrinks to the stock set, initials and the `off` switch).

## 2. What was and was not done

Done today (2026-10-28), from primary sources:

- Read the Gemini pricing, image generation, Interactions API, terms, abuse monitoring and available regions pages; the OpenAI pricing, image generation and your-data pages; the AWS Bedrock model lists in `ap-southeast-1`, `us-east-1`, `us-west-2` (read-only `aws bedrock list-foundation-models`) and the Bedrock data protection page.
- Probed `Bun.Image` on Bun 1.4.2 (host) and in `oven/bun:1.4.4-alpine` (linux/amd64, `--network none --read-only --memory 128m --user 1000`).

**Not done, and why:**

- **No sample portraits, so no identity-preservation result.** There is no `GEMINI_API_KEY` or `OPENAI_API_KEY` in this environment (presence checked only, values never read) and no consented team photos. The plan asks for 5 to 10 samples; that run is gate G1 below. Identity claims in section 3 come from vendor documentation, not from our own output.
- **No measured latency or provider byte sizes.** Section 5 and 6 label every figure as measured, vendor-claimed or budget.
- **`linux/arm64` not run.** OpfaOS is `t4g.large` (arm64); the local Docker cannot execute arm64 images (`exec format error`). Gate G3.
- **No Bedrock invocation.** No photo, and Bedrock fails on region and fit anyway (section 3).

Samples, when made, go in `docs/research/samples/`. `.gitignore` already ignores everything under `docs/research/` except dated `.md` files (verified with `git check-ignore`), so they cannot be committed by accident.

## 3. Provider comparison

Facts verified today. "Claim" means vendor text, not our measurement.

| | **Gemini API** (recommended) | **OpenAI image edit** | **AWS Bedrock** |
|---|---|---|---|
| Model for this job | `gemini-nano-banana-2.1` (default), `gemini-3.1-flash-lite-image` (cheapest), `gemini-3.1-flash-image` (previous gen) | `gpt-image-2` (also `gpt-image-1.5`, `gpt-image-2.5-sunburst/flare`) via `/v1/images/edits` | Stability Image Services only: `stable-style-transfer-v1:0`, `stable-image-control-structure-v1:0` |
| Plan's model | `gemini-2.5-flash-image` is **deprecated and shut down on 2026-10-02**. The plan and Q4 must stop naming it | `gpt-image-1` was shut down 2026-10-23 | Nova Canvas reached end of life 2026-09-30; not in any region's list today |
| Identity from one photo | Family is sold on character consistency and conversational editing (claim). Lite is "not optimized for multiple reference inputs"; one photo is fine but 2.1 is the safer pick for faces. **Unmeasured** | `gpt-image-2` processes every input image at high fidelity automatically (claim). Faces are a known strength of edits. **Unmeasured** | Style transfer and control structure keep structure/pose and repaint by prompt or reference. Likeness is whatever the structure carries. Weakest fit; **unmeasured** |
| List price per image | 2.1: **US$0.0336** (1K output) plus input at US$1.50 per 1M tokens. Lite: US$0.0336 plus input at US$0.25 per 1M. 3.1 Flash Image: US$0.067. Batch/Flex are half but asynchronous | `gpt-image-2` 1024x1024 output only: low US$0.006, **medium US$0.053**, high US$0.211. Edits add image input tokens at US$8 per 1M (estimate: 0.01 to 0.02 per 768 px photo) | style transfer US$0.08, control structure US$0.07 (third-party price tracker dated Oct 2026; AWS page not parsed) |
| Training on our data | Paid tier: **no**. Free tier: yes, so the key must belong to a billing-enabled project | No (API data is not used for training since 2023-03-01) | No; model providers have no access to prompts or completions (Bedrock data protection page) |
| Retention | Abuse monitoring keeps prompts, context **and outputs for 55 days**, human review possible for flagged items. Interactions API also stores each call for 55 days unless **`store: false`** | Abuse logs **30 days**; Zero Data Retention needs OpenAI approval. Image inputs are CSAM-scanned and kept for manual review if flagged, even under ZDR | Not stored by providers; abuse detection is AWS's (retention of that path not verified today) |
| Safety | Prohibited Use Policy filters, SynthID watermark on outputs, tunable safety settings; terms bar apps "likely to be accessed by" under-18s | `moderation: auto` default, `moderation_blocked` error with stage and categories | Stability service filters; details not verified |
| Latency | Lite about 4 s, full Nano Banana 2 about 20 s (third-party reports, claim); Google targets sub-2 s for Lite (claim) | "Up to 2 minutes" for complex prompts (OpenAI doc); JPEG output is faster than PNG | Not known |
| Output size | `image_size`: 1K only on Lite; 512px only on 3.1 Flash Image; **2.1 offers 1K, 2K, 4K, not 512**. `mime_type: image/jpeg` is selectable | 1024x1024 square is fastest; `output_format` png/jpeg/webp and `output_compression` | Up to 1 MP, PNG/JPEG |
| From OpfaOS (`ap-southeast-1b`) | Reachable over HTTPS. Singapore and Vietnam are on the available-regions list | Reachable. Regional endpoints include Singapore (`sg.api.openai.com`), Japan, India, Korea, US and EU; the data-residency eligibility of image edits per region was not checked | **No image models in `ap-southeast-1`.** Stability services exist in `us-east-1` and `us-west-2` only: cross-region calls and cross-region data |
| Credential shape | One API key, `GEMINI_API_KEY`, fits the host env-file pattern | One API key, fits | IAM/SigV4 or a Bedrock API key; heavier, hand-signed requests without the AWS SDK |
| Needs a dependency | No (REST `fetch`) | No (REST `fetch`, multipart) | Probably (SigV4) |

Why not the others:

- **OpenAI** is a credible second adapter: similar cost (about US$0.06 to 0.07 at medium quality with the input image), shorter log retention (30 days vs 55) and a clear moderation error. It loses on the default because its retention story needs an approval to improve, latency is documented as up to 2 minutes, and Google's price and speed are better. Keep it as the planned fallback adapter behind the same `AvatarStylizer` interface; do not build it in V1.
- **Bedrock** fails on fit: no image model in the host region, one retired model, and the surviving Stability tools restyle structure rather than draw a likeness. Its one real advantage is retention (providers cannot see data), which does not outweigh that. Revisit only if Keios needs data to stay inside AWS.

## 4. Cost per avatar

Gemini `gemini-nano-banana-2.1`, standard tier, one 768 px selfie in, one 1K image out:

| Part | Basis | US$ |
|---|---|---|
| Output image | 1,120 tokens at US$30 per 1M | 0.0336 |
| Input image | at most about 1,120 tokens at US$1.50 per 1M (assumption, token count of a 768 px input not measured) | up to 0.0017 |
| Input text | style prompt about 300 tokens at US$1.50 per 1M | 0.0005 |
| Thinking | `thinking_level: minimal`, assume up to 300 tokens at US$7.50 per 1M (default `medium` costs more) | up to 0.0023 |
| **Total** | | **0.034 to 0.038, plan with 0.036** |

- Daily cap of 150 avatars: US$5.4/day (up to US$5.7), about US$165 per 30 days if the cap is hit every day. Real pilot use will be far lower.
- A failed or blocked call may still bill input; V1 must not retry automatically (the plan already says no double billing).
- Lite is US$0.0336 + about US$0.0003: no saving worth weaker faces. Batch and Flex halve the price but are asynchronous; a person waiting at a table cannot use them.

## 5. Latency

Nothing was measured. Treat these as budgets until gate G2:

| | p50 | p95 | Basis |
|---|---|---|---|
| Provider call | 15 s | 40 s | budget; vendor reports about 4 s (Lite), about 20 s (full Nano Banana 2) for text-to-image, editing is not quoted |
| Resize + WebP (server) | under 25 ms | under 60 ms | measured 2 to 25 ms on a synthetic 1024 px image, x64 alpine container |
| Upload of the browser-downsized selfie | 0.3 s | 2 s | estimate, 768 px JPEG about 60 to 150 KB on venue Wi-Fi |

V1 settings that follow: HTTP timeout to the provider **45 s**, job marked `failed` after that (does not consume quota), stuck-pending sweep stays at 2 minutes (plan), client polls every 1.5 s with a visible "can mất vài chục giây" state and a cancel.

## 6. Bytes and image pipeline

### Decision: `Bun.Image`, no dependency

The container has no native image library and no `RUN` step. Bun 1.4 ships `Bun.Image` inside the runtime: it decodes JPEG, PNG, WebP, GIF, BMP, TIFF, HEIC and AVIF, resizes, and encodes JPEG, PNG, WebP (and AVIF/HEIC). Chosen pipeline, server-side in `account/avatar/`:

1. Provider returns a base64 1K **JPEG** (`mime_type: image/jpeg`).
2. Check magic bytes JPEG (`FF D8 FF`), decoded size at most 4 MiB, then `new Bun.Image(bytes).metadata()` must report a square-ish image (width and height each 512 to 2048).
3. `new Bun.Image(bytes).resize(256, 256).webp({ quality: 80 }).bytes()`.
4. Store only that WebP. If it is over **64 KB** (cap), re-encode at quality 60 once; still over, fail the job. The provider JPEG is never stored.

Measured in `oven/bun:1.4.4-alpine` (linux/amd64, `--read-only --network none --memory 128m --user 1000`, same as the shipped rooms container's constraints) on a synthetic 1024x1024 flat-colour "face" image (43 KB source JPEG). Real portraits have more detail, so use these as a floor, not as the expectation:

| Output | WebP q80 | JPEG q80 | Time |
|---|---|---|---|
| 512x512 | 5.8 KB | 11.9 KB | 19 to 22 ms |
| **256x256** | **2.4 KB** | 4.7 KB | 5 to 6 ms |
| 192x192 | 1.8 KB | 3.5 KB | 5 to 6 ms |
| 128x128 | 1.2 KB | 2.2 KB | 2 to 3 ms |

Expected real size at 256 px: 6 to 20 KB WebP (flat cartoon with bold outlines compresses well; this is an estimate until G1). Why 256 px: avatars show at 32 to 96 CSS px (seat chip, score bar, game over), so 256 covers 2.5x density. Storage at 150 per day, 20 KB each: 3 MB per day.

### Alternatives considered

| Option | Verdict |
|---|---|
| Pure-JS dependency (for example `jpeg-js` 0.4.4, 76 KB unpacked, plus a PNG/WebP encoder) | Fallback only if G3 fails. Pure JS has no WebP encoder worth pinning (the WASM ones ship about 900 KB); store a 256 px JPEG instead. Any dependency is a separate commit, pinned, flagged to Keios (plan section on dependencies) |
| Ask the provider for a small image | Not available on the default model: 512px exists only on `gemini-3.1-flash-image`; 2.1 and Lite start at 1K |
| Store the provider JPEG with a size cap | Works, but 1K JPEGs are likely 100 KB and up (unmeasured), 5x to 20x the WebP, for no benefit. Last resort |
| Let the browser resize the result and re-upload | **Rejected.** The id is a public capability and the server would store whatever bytes a client sends, which defeats provider moderation |

The browser still crops the selfie square, downsizes to at most 768 px and re-encodes before upload (plan section 4.3). That drops EXIF from the selfie. The selfie never reaches `Bun.Image`.

### Risk to close: arm64

Production is `linux/arm64`. The musl/amd64 result above is expected to carry over because `Bun.Image` is part of the Bun binary (`Bun.Image.backend` reports `bun`), but it was **not run on arm64**. Gate G3.

## 7. Safety, retention and consent consequences

1. **Provider retention is not zero.** Gemini keeps the selfie (as "contextual information") and the output for up to **55 days** for abuse detection, can show flagged items to human reviewers, and does not train on them (paid tier). The plan's Q5 says "never stored; provider-side retention follows paid-API terms": that holds, but the consent sheet must say it plainly. Suggested wording for A0/V2 to adopt (Vietnamese; copy owners adjust):
   "Ảnh selfie chỉ dùng để tạo avatar và Lexcraft không lưu lại. Ảnh được gửi tới Google (Gemini API) để xử lý; Google có thể giữ bản sao tối đa 55 ngày để phát hiện lạm dụng và không dùng để huấn luyện mô hình. Tôi từ 18 tuổi trở lên và đây là ảnh của tôi."
2. **Send `store: false`.** The Interactions API stores every call for 55 days by default (that is separate from the abuse log). Always set it; V1's contract check should assert the request body carries it. Do not use `previous_interaction_id`.
3. **Adults only.** Google's Additional Terms (effective 2026-03-23) forbid API clients "directed towards or likely to be accessed by" under-18s. Lexcraft is a pub game and the Friendly Bet already carries an 18+ affirmation. Gate the avatar studio behind the same "Tôi từ 18 tuổi trở lên" tick (reuse the F2 affirmation; guests keep it in `localStorage`), and say so in the consent sheet. This also keeps minors' selfies out of the pipeline.
4. **Terms scope.** The same terms describe the Gemini API as for developers building for "professional or business purposes, not for consumer use". A venue-engagement product is a business use, but Keios should confirm this reading before launch.
5. **Fail closed.** If the response has no image, has more than one, is blocked, or does not pass the pipeline checks, mark the job `failed`, show the stock-avatar hint, consume no quota. Never fall back to showing the raw selfie.
6. **Personal data in Vietnam.** A face photo sent to a US provider is a cross-border transfer of personal data. This is not legal advice: confirm with counsel what Decree 13/2023 and the 2026 personal data law require (consent record, transfer impact assessment) before the public launch. The consent version and time that the plan already stores are the base for it.
7. **Operator controls** stay as planned: per-user and global caps, `AVATAR_PROVIDER=off`, removal by SQL on `avatar`, delete by owner, no logging of selfie bytes (V1 test greps for a marker sequence).

## 8. OpfaOS fit and credentials

- **Service:** `lexcraft-account` (port 3022) is the only caller. `lexcraft-rooms` stays secret-free and offline.
- **Env file** (host-only, read through compose `env_file`, never in git or Komodo): `/etc/komodo/lexcraft-account.env`.
  - `GEMINI_API_KEY`: key from a **billing-enabled** Google Cloud project (a free-tier key trains on submitted content; refuse to start the Gemini adapter if Keios cannot confirm paid tier). Restrict the key to the Generative Language API, and by IP to the Elastic IP `52.221.30.100` where Google allows it.
  - `AVATAR_PROVIDER=gemini|off|fake` (default `off` until gates pass; `fake` for tests).
  - `AVATAR_MODEL=gemini-nano-banana-2.1` (a variable, not a constant: the plan's own model was shut down on 2026-10-02).
  - `AVATAR_DAILY_CAP=150` and the per-user/per-bucket limits from the plan.
- **Network:** the account container needs outbound TCP 443 to `generativelanguage.googleapis.com`. No inbound change; confirm outbound 443 is open on the host (not checked in this spike).
- **Dependencies:** none. The adapter is a `fetch` POST to `https://generativelanguage.googleapis.com/v1beta/interactions` with header `x-goog-api-key`. Do not add `@google/genai`.
- **Secrets hygiene:** the key must not appear in logs; the logger logs provider name, status, duration and byte counts only. A Google Cloud budget alert is a second cost fence beyond `AVATAR_DAILY_CAP`.
- **Image build:** `COPY` only, as for rooms; `Bun.Image` is part of the base image's Bun. Bun version for the account image must be at least what G3 verified (`oven/bun:1.4.4-alpine`, pinned like the other stacks).

## 9. Gates before `AVATAR_PROVIDER=gemini` in production

| Gate | Check | Pass bar | Owner |
|---|---|---|---|
| G1 Quality | 8 to 10 consenting photos (mixed skin tones, glasses, beard, hijab or cap, low light, phone camera), the style prompt below, `gemini-nano-banana-2.1`. Save to `docs/research/samples/` (ignored) | At least 7 of 10 recognised by the person and one friend; no text, logo, second person or background copied; no output the team would not show in a pub | Keios or a team member with the key |
| G2 Latency | At least 20 calls over venue-like Wi-Fi from OpfaOS, record seconds and response bytes | p95 at most 40 s, failure rate under 10 %; record p50/p95 and bytes in this note | V1 contract script |
| G3 arm64 | Run the section 6 pipeline in `oven/bun:1.4.4-alpine` on `linux/arm64` (OpfaOS, `--network none`, throwaway container) with a real provider JPEG | Decodes, resizes, WebP under 64 KB, under 100 ms; otherwise use the JPEG fallback and flag the dependency | V1 |
| G4 Paid tier | Billing-enabled project, key restricted, budget alert set, `store: false` accepted by the API | Confirmed by Keios | Keios |
| G5 Consent | A0/V2 consent copy names Google, 55 days, no training, 18+ | Matches section 7 | A0, V2 |

If G1 fails on `gemini-nano-banana-2.1`, retry once with `gemini-3.1-flash-image` (US$0.067, about 2x cost; cap spend would be about US$10/day). If that fails too, try OpenAI `gpt-image-2` at medium quality with a second adapter. If no provider passes G1 and the retention bar in section 7, the feature ships with stock avatars only (plan, V0 acceptance).

## 10. Final style prompt: `lexcraft-pub-v1`

Lives in `account/avatar/style.ts` as a versioned constant. Text sent with the image (single block, English; no user text is ever added):

```text
Turn the person in the attached photo into a friendly cartoon avatar portrait.

Likeness: keep this person recognisable. Match face shape, skin tone, eye shape and colour, eyebrows, nose, mouth, hair colour, length and style, facial hair, glasses, headwear, and visible jewellery from the photo. Keep an easy, friendly smile if the photo is neutral. Do not beautify, slim, age up or down, or change gender presentation or ethnicity.

Composition: one person only, head and shoulders, centred, facing the camera in the same direction as in the photo, shoulders cropped by the bottom edge, small even margin of background around the head. Square 1:1.

Style: flat vector illustration, bold dark brown outlines of even thickness, simple cel shading with at most two tones per colour area, large simplified eyes with a small highlight, smooth simple shapes, no gradients, no texture, no photographic detail.

Clothing: keep the colours and basic shape of the top from the photo, simplified.

Palette and background: warm pub palette of amber, copper, cream and deep green. Background is one plain solid warm amber colour, edge to edge. No pattern, scenery, props, drinks, frame or border.

Ignore everything in the photo except this person's face, hair and upper clothing. Do not copy any background, other people, text, logos or brands. No text, letters, numbers or watermark anywhere. Family-friendly: no nudity, no weapons, no cigarettes, no alcohol.
```

Request shape (REST, to be confirmed field by field in G2; names are from the current docs):

```json
{
  "model": "gemini-nano-banana-2.1",
  "store": false,
  "input": [
    { "type": "text", "text": "<lexcraft-pub-v1>" },
    { "type": "image", "mime_type": "image/jpeg", "data": "<selfie base64, at most 768 px>" }
  ],
  "response_format": { "type": "image", "mime_type": "image/jpeg", "aspect_ratio": "1:1", "image_size": "1K" },
  "generation_config": { "thinking_level": "minimal" }
}
```

Notes for V1:

- The prompt is the only text: the user supplies the selfie and nothing else (plan section 4.3).
- The response carries the image in `steps[]` entries of type `model_output` (SDK convenience: `interaction.output_image`). Read base64 `data` from the image block; assert exactly one image. The exact JSON path was not exercised here (no key); the contract check confirms it.
- Any new look is a new version string (`lexcraft-pub-v2`); stored avatars keep the version they were made with.
- Sample-run recipe for G1/G2 (not committed code): resize each photo to 768 px JPEG, `curl -s -X POST https://generativelanguage.googleapis.com/v1beta/interactions -H "x-goog-api-key: $GEMINI_API_KEY" -H 'Content-Type: application/json' -d @req.json`, time it with `-w '%{time_total}'`, decode the base64 image to `docs/research/samples/NN.jpg`. Delete the source photos afterwards.

## 11. Follow-ups for other units

These are outside V0's files; recorded here so owners can act.

- **A0 / DESIGN.md and the plan:** replace `gemini-2.5-flash-image` and "about US$0.039 per image" (plan section 2) with `gemini-nano-banana-2.1` and about US$0.036; cap 150/day is about US$5.4 to 6.0 per day. Q4: "Gemini on the paid API; model name is configuration (`AVATAR_MODEL`)". Q5: add "provider keeps a copy up to 55 days for abuse detection; consent names Google". Add the 18+ tick as a prerequisite for the avatar studio.
- **V1:** pipeline = `Bun.Image` (no dependency to add; plan's "pure-JS resize dependency" line can be dropped if G3 passes); `store: false`; 45 s provider timeout; 64 KB cap; env names in section 8; adapter behind `AvatarStylizer` so OpenAI can be added later.
- **V2:** consent sheet copy per section 7; the browser downsize/re-encode stays; no resize of results in the browser.
- **Z / venue run:** record G1 and G2 results back into section 9 of this note, with cost from the Google billing page.

## 12. Sources (read 2026-10-28)

- Gemini pricing: https://ai.google.dev/gemini-api/docs/pricing (Nano Banana 2.1, 2 Lite, 2, Pro, 2.5 Flash Image deprecation notice)
- Gemini image generation: https://ai.google.dev/gemini-api/docs/image-generation (model list, sizes, thinking levels, SynthID)
- Gemini Interactions API data retention: https://ai.google.dev/gemini-api/docs/interactions (`store`, 55 days)
- Gemini terms: https://ai.google.dev/gemini-api/terms (paid vs unpaid data use, age rule, business-use wording)
- Gemini abuse monitoring: https://ai.google.dev/gemini-api/docs/abuse-monitoring (55-day retention, human review)
- Gemini available regions: https://ai.google.dev/gemini-api/docs/available-regions
- OpenAI pricing and image generation: https://platform.openai.com/docs/pricing, https://platform.openai.com/docs/guides/image-generation
- OpenAI data controls: https://platform.openai.com/docs/guides/your-data (30-day abuse logs, ZDR, CSAM scanning of image inputs, `/v1/images/edits`)
- Bedrock data protection: https://docs.aws.amazon.com/bedrock/latest/userguide/data-protection.html; Nova Canvas end of life: https://docs.aws.amazon.com/bedrock/latest/userguide/model-card-amazon-nova-canvas.html; Stability style transfer card: https://docs.aws.amazon.com/bedrock/latest/userguide/model-card-stability-ai-stable-image-style-transfer.html
- Bedrock Stability prices (third party, not AWS): https://models.litellm.ai/models/stable-style-transfer, https://models.litellm.ai/models/stable-image-control-structure
- Nano Banana 2 Lite latency claims (third party): helicone, eesel, apiyi posts and ai.google.dev model page
- Local checks: `aws bedrock list-foundation-models --by-output-modality IMAGE` in `ap-southeast-1` (empty), `us-east-1` and `us-west-2` (Stability only; SD3.5/Core/Ultra also in `us-west-2`); `aws ec2 describe-instances` placed `i-06f2143b75567e68f` in `ap-southeast-1b`; `Bun.Image` probe scripts in `/tmp` (not kept)
