# Optional image editing

Inkform can resize and sharpen the visible design offline. Open **AI → Upscale offline** to see the target dimensions and confirm. This uses local sharpening and Lanczos resizing up to 2×, capped at 4096 pixels on the long edge. It cannot reconstruct missing detail.

For generative edits, use **AI → Open AI tools** and enter the HTTPS address and access code of a trusted Inkform gateway. Connecting requests only the model list. The first model starts selected. Tap model names to change the selection. Review the input list and count before pressing **Generate**. Each selected model receives one request and may charge for it. Inkform makes requests sequentially without retries. Canceling stops later requests and attempts to abort the active one. A provider may already have received and billed it.

## What leaves the device

All requests include the prompt and selected model. Only **Generate** uploads images. The visible canvas includes visible client photos and composited layers. A mask restricts changes, but the provider still sees the entire visible canvas. Obtain permission for all photos and review the gateway and provider retention policies first.

| Tool | Images sent | Behavior |
| --- | --- | --- |
| From references | 1–4 selected photos | Creates a new design. The existing canvas stays local. |
| Blend | Visible canvas and 1–4 selected photos | The first input is the composition. Specify which features to retain from each reference. |
| Edit selection, Fill gaps | Visible canvas and brush mask | In Brush, choose Select. Paint the area and return to AI without extracting or erasing it. Empty or fully restored selections stop before upload. |
| Expand | Padded canvas and border mask | Adds approximately 25% of the corresponding dimension on each side. The center is rendered at up to 2730 pixels on the long edge to fit the expanded frame. |
| Edit design, Redesign, Cover-up, Change style, Lettering | Visible canvas | Describe the edit. Cover-up uses a photo already on the canvas. Lettering can misspell words. Review design feasibility and spelling before use. |
| Enhance | Visible canvas | The model restores detail. Inkform resizes its result to the original aspect ratio, up to 2× and at most 4096 pixels on the long edge. |

Selected references are shown locally, re-encoded as PNG up to 1280 pixels and included only for the first two tools. Ordinary edits and blends render the canvas at up to 2048 pixels on the long edge. Selection edits and enhancement use the full canvas. The app removes temporary input copies after processing and releases references on removal, server change or closing the tools. Interrupted app sessions may leave files in private storage. Generated alternatives are stored locally. Prompts, credentials and selected reference paths are excluded from the project.

Providers can redraw more than requested. For selection edits and expansion, Inkform resizes the response to the input frame and restores all protected pixels locally. The new region can still show a seam. Other tools can change the entire composition. **Use this result** commits a single layer at the displayed output size. Undo restores the previous layers. Closing the preview leaves the project unchanged.

## Gateway setup

1. Copy `apps/gateway/.env.example` to the ignored `apps/gateway/.env`. Set distinct `ACCESS_TOKEN` and `PROVIDER_KEY` values, an HTTPS `EDIT_ENDPOINT` for multipart edits and `MODELS` with one to four distinct, comma-separated names. Never put the provider key on a phone or in source control.
2. Run `pnpm --filter @inkform/gateway start`. It listens on loopback port 3030 unless `PORT` overrides it. Use a private HTTPS reverse proxy with usage limits, disabled body and credential logging, and no redirects. Preserve the response header `X-Inkform-Edits: 2`. The app checks it to avoid sending advanced requests to an older gateway.
3. Configure models that support the inputs you intend to use. The gateway does not check capability or pricing. A model that accepts only a single image may reject blending or ignore a mask.

Both routes require bearer authentication using the gateway access token. `GET /models` returns the configured names. `POST /edit` accepts multipart `model`, `mode`, a nonempty `prompt` of up to 1500 characters and the following PNG fields.

| Mode | Required file fields |
| --- | --- |
| `reference` | 1–4 repeated `reference` fields |
| `blend` | One `image` and 1–4 repeated `reference` fields |
| `region`, `repair`, `expand` | One `image` and a same-size RGBA `mask` with transparent editable pixels |
| `edit` (default), `redesign`, `cover`, `style`, `lettering`, `enhance` | One `image` |

The gateway checks PNG headers, dimensions up to 4096 per side, field combinations and a combined 24 MiB file budget. The HTTP request limit is 25 MiB including multipart overhead. The server forwards a bearer-authenticated multipart request to the configured provider. It supplies `model`, a tool-specific instruction plus the prompt, and either `image` for one input or repeated `image[]` fields for multiple inputs in order. Masked requests also supply `mask`. No filename from the client is forwarded.

The provider must return a base64 image in `data[0].b64_json` within 180 seconds. The gateway returns it in `image` with a maximum encoded length of 24 MiB. The native decoder accepts PNG, JPEG and WebP up to 32 megapixels. Results retain their dimensions within the canvas limit except for the masked and enhancement operations above.

## Verification without a provider

```sh
bun test apps/gateway/src/edits.test.ts apps/mobile/src/editor/ai.test.ts
cargo test --release --manifest-path packages/graphics-rs/Cargo.toml ai::
```

The tests use synthetic images and injected provider responses. They cover upload choices, authorization, model filtering, masked edits, outpainting, output dimensions, cancellation and cleanup. They do not measure artistic quality, provider billing, or device performance.
