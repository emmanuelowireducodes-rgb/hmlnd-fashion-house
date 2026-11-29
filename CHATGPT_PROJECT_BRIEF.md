# HMLND Project Brief for ChatGPT

Use this document as the working context when helping build, improve, debug, or prepare the HMLND website. Treat the repository as the source of truth. Inspect the relevant files before recommending or making changes, and distinguish implemented features from prototypes and future plans.

## 1. Project overview

**HMLND** (pronounced and styled as “Homeland”) is a Ghanaian fashion and streetwear brand website. The name expands to **Heritage Memory Language Narrative Divinity**. The site combines a fashion storefront, editorial project pages, a custom clothing design enquiry experience, and a private local content management area called **HMLND Studio**.

The brand story centers on heritage, belonging, memory, place, and contemporary clothing. The current site uses campaign imagery, tonal garment photography, editorial typography, and a considered, minimal visual presentation. Keep the result feeling like a distinctive fashion label rather than a generic ecommerce template.

The repository currently contains demonstration product, price, and editorial content. Treat it as prototype content unless the owner supplies approved production copy, product data, imagery, prices, or brand specifications. Do not present placeholder content as verified fact.

## 2. Goals

- Build a polished, responsive HMLND website that expresses the brand clearly.
- Let visitors explore collections, products, editorial projects, and the custom clothing experience.
- Provide a useful local Studio interface for preparing and previewing homepage content and managing products, collections, inventory, orders, and media.
- Keep the site accessible, fast, search-friendly, and straightforward to maintain.
- Preserve the client’s supplied identity assets and central brand styling.
- Keep the current connected Git branch and published history intact.

## 3. Technology and project conventions

- React 19 and TypeScript.
- TanStack Start and TanStack Router with **file-based routing**.
- Vite for local development.
- Tailwind CSS 4, with existing shared UI components and project-specific CSS.
- TanStack React Query for query-client support.
- A local Node.js Studio API using Node 22’s experimental `node:sqlite` for development data.
- Vitest and Testing Library are present for the existing test suite.
- Static output is created in `dist` for deployment; the local intermediate server build is not a deployment artifact.

Use the repository’s existing patterns and dependencies. Avoid introducing another framework, router, design system, or package without a concrete reason. TanStack Start routes belong in `src/routes`; do not create Next.js or Remix-style route folders. `src/routes/routeTree.gen.ts` is generated and should not be edited by hand.

### Main commands

```sh
npm install
npm run dev
npm run test
npm run test:studio
npm run lint
npm run build
npm run preview
```

`npm run dev` is intended to start both the Vite storefront and local Studio API. If starting services separately is necessary, use `npm run dev:storefront` and `npm run dev:studio-api`. The API listens on `127.0.0.1:4310`; Vite proxies `/api` to it. The Vite development server normally uses port `5173`. The static preview server uses port `4173` and serves the generated `dist` folder.

The local Studio database is created in `.data/studio.sqlite`; uploaded local media is stored under `.data/media`. Local owner setup and bootstrap credentials are development-only; follow `README.md` and `docs/hmlnd-studio-architecture.md` before changing authentication or persistence. Do not expose secrets or place credentials in source control.

## 4. Brand rules that must be preserved

- Brand colours, typography tokens, and shared global styles are centralized in [`src/styles.css`](src/styles.css). Update or extend those tokens there instead of scattering brand values through components.
- Adobe Fonts is configured through `BRAND_FONT_KIT_URL` / `VITE_BRAND_FONT_KIT_URL` in [`src/routes/__root.tsx`](src/routes/__root.tsx). Do not invent a kit URL or claim a font is licensed. If no kit URL is supplied, retain the configured fallback fonts.
- The supplied logo assets are `public/hmlnd-logo-dark.png` and `public/hmlnd-logo-light.png`. Render the logo through [`src/components/site/Logo.tsx`](src/components/site/Logo.tsx), not by recreating it as text or a new approximation.
- Preserve the exact HMLND brand spelling and its supplied logo. Do not casually rename the brand or rewrite its name expansion.
- Product colour swatches are product data, not necessarily the site’s brand palette.
- Keep designs responsive and usable on touch screens and keyboard. Preserve semantic HTML, visible focus behavior, alt text, and reduced-motion considerations.

## 5. Site architecture and main routes

The shared shell is in `src/routes/__root.tsx`; it provides the site header and footer, cart provider, page outlet, SEO defaults, and toast notifications. Studio pages omit the public storefront header and footer.

Current route files include:

| Route | Purpose |
| --- | --- |
| `/` | Homepage with campaign imagery, Mainline carousel, seasonal and custom clothing sections, and newsletter/editorial content. |
| `/collections/:handle` | Collection landing and product listing. Current demo collections include Mainline and Summer Christian Shirts. |
| `/products/:slug` | Product detail pages with product information and variants. |
| `/projects` | Editorial project index. |
| `/projects/:slug` | Editorial story/lookbook pages. Current project records are explicitly demo content. |
| `/customised` | Custom clothing journey and design/editor prototype. |
| `/cart` | Local browser shopping bag/cart prototype. |
| `/search` | Search experience. |
| `/account` | Account page prototype. |
| `/studio` and `/studio/*` | Local Studio login, homepage builder, and management sections. |
| `/robots.txt`, `/sitemap.xml` | Search crawling endpoints; the sitemap needs the final site origin configured. |

Dynamic route filenames use TanStack conventions such as `products.$slug.tsx` and `collections.$handle.tsx`. Check the route tree and route files before changing URLs.

## 6. Storefront features and current data model

- The homepage uses campaign assets and the `MainlineCarousel` component, and fetches homepage settings from `/api/site/home` so Studio-managed content can override defaults.
- Collection and product demo data lives in `src/lib/catalog.ts`. Prices use **pesewas** (GHS minor currency units) to avoid floating-point money errors. Keep currency formatting and calculations consistent with that representation.
- Published product/collection fetch helpers are defined alongside demo data. Do not assume these are backed by a production commerce database.
- Cart state and cart calculations live in `src/lib/cart.tsx` and `src/lib/cart-math.ts`.
- Editorial demo content lives in `src/lib/projects.ts`.
- Shared site components live in `src/components/site/`; reusable product UI lives in `src/components/product/`; shared UI primitives live in `src/components/ui/`.
- The custom editor is under `src/features/customised/`. It currently uses editor/mockup assets and client-side design state. The required approved transparent garment artwork set is documented in `public/images/customised/garments/README.md`; those 36 final assets are not present yet. Do not claim the required asset set has been integrated.
- Newsletter signup, custom enquiries, checkout, and account behavior are prototypes unless the repository has since gained an explicitly documented real integration.

## 7. HMLND Studio and local API

Studio is a local content and operations interface, not proof of a deployed production CMS. It includes route sections for:

- Homepage preview and content builder.
- Products and variants.
- Collections and product assignments.
- Inventory.
- Orders (local management data; not a payment provider integration).
- Media library.
- Authentication, sessions, trusted-device/PIN convenience features, and security controls for local development.

The API and SQLite schema are in `scripts/studio-server.mjs` and `db/migrations/`. Treat changes to authentication, database migrations, session behavior, permissions, and data persistence carefully. Preserve existing data and migration history; prefer additive migrations and follow the architecture documentation. Local credentials and development-only authentication are not production security claims.

## 8. SEO and deployment

- SEO helpers are in `src/lib/seo.ts`; crawling helpers and route handlers live in `src/lib/crawling.ts` and the relevant route files.
- Configure `VITE_SITE_URL` to the real public origin in the build environment before generating production canonical URLs, social metadata, and the sitemap. Do not invent a production domain.
- Search, account, and cart pages are intended to be `noindex`; keep these choices deliberate.
- Build with `npm run build`, then deploy the **contents of `dist`** using the project’s documented static hosting workflow. Do not upload `.static-build`, `.output`, `.data`, or the whole repository as the site artifact.
- See `README.md` for Netlify drag-and-drop deployment instructions and the environment variable rebuild requirement.
- Before a public launch, replace demo content, verify real product claims and pricing, configure the actual domain, and verify the built page source and sitemap.

## 9. Important limitations: do not overstate these

The README describes these as prototype or not yet connected unless explicitly updated in the repository:

- Product catalogue, prices, editorial stories, and some imagery are demos/placeholders.
- Checkout and live payment processing are not connected.
- Accounts are prototypes and are not connected to production authentication.
- Newsletter and custom enquiry form submissions are not connected to a production service.
- Studio’s SQLite persistence and owner/security setup are local development infrastructure, not a production database/auth deployment.
- Product or inventory management screens do not imply a live fulfillment, payment, or shipping integration.
- The customized editor’s approved 36-piece transparent garment asset set has not been supplied yet.
- Final public origin, production Adobe Fonts kit URL, and approved production copy/assets must come from the owner/client.

When asked to implement one of these integrations, first inspect the code and explain any required provider credentials or client decisions. Do not fabricate API keys, product facts, approved images, or business rules.

## 10. How ChatGPT should collaborate on this repository

1. Read the relevant files and any nearby project documentation before editing. `README.md`, `AGENTS.md`, `docs/`, and route-specific notes may contain important constraints.
2. Understand whether the user wants an explanation, a design proposal, a code change, a preview, or deployment. Make a sensible assumption for routine reversible choices; ask only when a missing business decision materially affects the result.
3. For implementation work, make the change in the shared repository, preserve existing behavior that is outside scope, and summarize the files changed and why.
4. Do not overwrite client assets or replace the existing logo with an approximation. Do not alter brand fonts/colors in scattered files.
5. Keep content truthful: distinguish demo information from approved production facts.
6. Follow the existing TypeScript, TanStack, React, CSS, and component patterns. Keep changes focused and accessible.
7. Do not rewrite or force-push published Git history. Keep the connected branch working.
8. Do not claim a task was tested, built, deployed, or previewed unless that action actually succeeded. Report the exact command and outcome when verification is requested or performed.
9. Do not add dependencies or run broad formatting that changes unrelated files without a clear need.
10. Give concise progress updates during longer tasks. At completion, state what changed, what was verified, and any concrete blocker or client input still needed.

## 11. Suggested opening instruction to ChatGPT

> You are helping me build the HMLND (Homeland) fashion website in this repository. Read `CHATGPT_PROJECT_BRIEF.md`, `AGENTS.md`, and relevant project files before making recommendations or edits. Treat the repository as the source of truth. Preserve HMLND’s client-supplied logo and centralized brand styles, keep demo content clearly identified, use the existing React/TypeScript/TanStack Start architecture, and never claim prototype functionality is live. When I ask for a change, implement it in the repo, verify it when appropriate, and tell me exactly what you changed and what still needs real client information.

## 12. Development handover — 2026-11-29

This section records the current Custom Design Studio implementation and its verification limits for the next Codex session. The repository remains the source of truth. Inspect the current worktree before editing: this handover and much of `src/features/` appear as untracked files, alongside other pre-existing modified and untracked user work. Do not reset, clean, or overwrite them.

### Current website and Studio architecture

- The site uses React 19, TypeScript, TanStack Start and TanStack Router file-based routes, Vite, Tailwind CSS 4, and shared project UI components. The local development setup has a Vite storefront plus a local Node.js Studio API using Node 22 `node:sqlite`.
- The public custom clothing page is `src/routes/customised.tsx`. It has a landing/enquiry journey; the customer enters the design workspace through its “Enter the design studio” action. The main editor is `src/features/customised/Editor.tsx`.
- The editor uses React Three Fiber and Three.js. `Garment3DViewer.tsx` lazily loads `Garment3DScene.tsx`, which creates the R3F `Canvas`, camera controls, lighting, and the imported model. The garment itself is loaded with Three.js `GLTFLoader` in `ImportedTShirtModel.tsx`.
- The current customer editing stage is configured to 3D (`stageMode` is fixed to `"3d"`). Preserve that direction. Internal Fabric/pattern canvas code remains for compatibility, project migration, and existing data paths; do not restore Pattern or Split navigation to the customer-facing editor.
- The local development API is configured for `127.0.0.1:4310`; Vite normally uses port `5173`. `npm run dev` starts both through `scripts/dev.mjs`. The storefront-only script is `npm run dev:storefront`; the API-only script is `npm run dev:studio-api`.

### Garment assets and integration status

- Original supplied oversized T-shirt GLB: [`public/models/tshirt/source/oversized_t-shirt.glb`](public/models/tshirt/source/oversized_t-shirt.glb). This is the high-resolution source and must remain untouched.
- Browser preview GLB: [`public/models/tshirt/preview/oversized_t-shirt-preview.glb`](public/models/tshirt/preview/oversized_t-shirt-preview.glb). `ImportedTShirtModel.tsx` currently loads this optimized preview path. The actual source GLB remains available separately.
- Supplied hoodie GLB: [`public/models/hoodie/source/PYROVEX  The Midnight Flame Hoodie.glb`](public/models/hoodie/source/PYROVEX%20%20The%20Midnight%20Flame%20Hoodie.glb). The hoodie has not been integrated into the Studio renderer. Its single combined mesh and original flame material still need independent inspection before any hoodie work.
- The current imported T-shirt renderer prepares UV-chart subsets from the preview GLB’s real mesh and UV coordinates. It does not use the old procedural shirt as the displayed T-shirt. Do not substitute procedural boxy geometry or another model.

### Design data, persistence, UV rendering, and important files

- `designModel.ts` defines `DesignProject` version 2, garment panels and artwork types. Image artwork can include a `surfaceAnchor` with source mesh name, triangle face index, UV, point, normal, and UV width/height. Text and shape properties remain in the same project model.
- `designPersistence.ts` serializes/restores the project in browser `localStorage` using `hmlnd.customised.design.v2`, and migrates older Fabric/customisation drafts. `designHistory.ts` supports project undo/redo. Preserve compatibility with those saved projects and legacy data.
- `ImportedTShirtModel.tsx` classifies triangles from the model’s UV atlas into front body, back body, left sleeve, and right sleeve, creates subset meshes using the imported geometry, and renders design textures on those real surfaces. The chart classification currently relies on the known UV atlas ranges in this file; do not describe this as verified seam-free editing.
- The UV artwork path composites the original material texture and fabric appearance onto 2048×2048 `CanvasTexture` atlases. A separate small preview texture is applied to the same subset geometry for placement feedback/selection adornments. This is surface texture rendering, not a floating image plane.
- `artworkTexture.ts` contains the legacy panel artwork texture painter. The legacy Fabric canvas path still exists in `Editor.tsx` and is not the intended customer-facing placement surface.
- Key files:
  - `src/features/customised/Editor.tsx` — upload/library, project/selection state, panel routing, inspector, save/history, and stage composition.
  - `src/features/customised/ImportedTShirtModel.tsx` — GLTF load, UV subset creation, surface textures, pointer hits/capture, artwork drag/transform callbacks, and preview/selection overlay.
  - `src/features/customised/Garment3DScene.tsx` — R3F scene, controls, lighting, imported-model mounting, and camera-mode gating.
  - `src/features/customised/Garment3DViewer.tsx` — lazy viewer boundary/loading and prop bridge to the scene.
  - `src/features/customised/designModel.ts` — project/artwork schemas and defaults.
  - `src/features/customised/designPersistence.ts` — local project save, restore, and migration.
  - `src/features/customised/designHistory.ts` — undo/redo history.
  - `src/features/customised/artworkTexture.ts` — legacy panel texture painter and shared artwork drawing helpers.
  - `src/routes/customised.tsx` — public `/customised` journey and editor entry point.

### Latest image interaction changes — code present, browser not verified

- Image upload accepts PNG, JPEG, and WebP files under the existing size/dimension limits. Selecting an uploaded library item enters placement mode. A surface hit provides UV coordinates and the renderer paints the temporary preview into a texture mapped to the imported garment geometry.
- Placement creates an image artwork object with a persistent ID and a `surfaceAnchor`. Moving it updates the same ID’s anchor and moves it between panel arrays as UV-chart classification changes; it is not intended to create a new artwork object during a drag.
- Pointer capture and cleanup handlers exist for pointer up, cancel, and lost capture. Camera controls are gated while an artwork drag is active and by the current camera/selection state. Actual repeatability and camera behavior still need real interaction testing.
- Selection adornments now include visible UV-textured corner handles and a rotation handle, rendered on the garment subset geometry. Handle gestures call the transform update path for the existing selected artwork ID. Width/height in millimetres and the anchor’s UV width/height are updated together, so the inspector reads the project data. This code has not been visually or interactively verified; do not call the handles functional until tested.
- A duplicate-print cause was identified in the renderer: surface-anchored images could be painted into the legacy artwork `CanvasTexture` at their panel coordinates and also drawn at their UV surface anchor. The latest change excludes anchored images from the legacy artwork texture painting and its per-panel image cache; the UV anchor renderer is intended to be their single rendering path. The UV canvas is cleared/rebuilt from project data on updates. Repeated drags and absence of ghost prints remain unverified in the browser.
- Recent code edits in the latest bug-fix attempt were in `Editor.tsx`, `ImportedTShirtModel.tsx`, `Garment3DScene.tsx`, and `Garment3DViewer.tsx`. Because the feature tree is currently untracked in Git status, inspect the worktree rather than relying only on `git diff` to understand these files.

### Text and other editing status

- Text tools and inspector controls exist in `Editor.tsx`, including wording, font, weight, size, colour, alignment, and rotation properties. The current add-text flow uses `window.prompt`; text was previously reported as difficult to enter, select, move, and manipulate. Inspect this full workflow and test it in a real browser before saying it works.
- Text and non-anchored artwork still use legacy/design-panel coordinate paths in parts of the editor. Do not assume they have the same reliable surface attachment as anchored images. Shapes, painting, and seam-aware cross-panel editing are not complete/verified customer workflows.
- Shoulder, armhole, sleeve curvature and UV seam behavior are important. The model’s triangle UVs are used, but independent surfaces are split into chart/panel textures; no seamless cross-chart or cross-seam behavior has been proven. Document exact limitations after visual testing.

### Latest checks and unresolved browser/server issue

- TypeScript (`tsc --noEmit`): **PASS** after the latest code edits.
- ESLint on `Editor.tsx`, `ImportedTShirtModel.tsx`, `Garment3DScene.tsx`, and `Garment3DViewer.tsx`: **PASS**.
- Focused Vitest run: **three files passed; four tests in `Editor.test.tsx` failed**. The failures include tests expecting the removed “2D Pattern” / “3D Garment” view controls and a jsdom failure because `window.prompt` is not implemented there. These failures were not resolved and must not be described as resolved.
- Actual browser acceptance tests: **NOT TESTED**. The latest attempt to start the combined `npm run dev` hit `EADDRINUSE` on API port 4310. A separate storefront attempt selected port 5174 after port 5173 was reported occupied, but HTTP requests to 5174 timed out and the attempted browser session did not open. Do not infer that the API is healthy from the port conflict. Inspect listeners/processes carefully; reuse healthy services and do not kill unknown or healthy processes. The latest image/handle code has not been visually verified.
- Do not treat static checks, a route response, or server startup as proof that a 3D interaction works.

### Required work for the next Codex session

1. Read `AGENTS.md`, `README.md`, and this file. Inspect `git status`, project files, and current server processes before making changes. Preserve all existing modified/untracked user changes and imported assets.
2. Inspect the latest image and text manipulation code and follow the pointer lifecycle from down through capture, move, release, selection, and a second gesture. Confirm that repeated movement updates one artwork ID and does not leave the prior texture print behind.
3. Resolve local server startup without killing healthy processes. Determine which process/API owns 4310 and which Vite process owns 5173/5174/5175; health-check API and frontend, then open the actual `/customised` route and enter the design workspace.
4. In the actual browser, upload a real test image, place it, record the visible/object count, drag repeatedly (at least five times), verify the former positions clear, resize with visible corner handles, rotate with the handle, and check the inspector updates.
5. Test text entry, selecting existing text, wording edits, movement, resizing, rotation, and camera interaction. Do not report text as functional until tested.
6. Save/reload the project and verify that only one editable image with its anchor and transform remains. Verify camera orbit when no artwork manipulation is active.
7. Fix failures discovered, rerun the relevant checks, and repeat the real-browser tests. Report each test as PASS, FAIL, or NOT TESTED. If browser access remains blocked, state the exact blocker and leave the interactions explicitly unverified.

### Permanent Custom Design Studio requirements

- Keep `public/models/tshirt/source/oversized_t-shirt.glb` preserved and keep the imported oversized T-shirt (through its optimized preview GLB) as the actual displayed garment. Never substitute procedural boxy geometry.
- Keep the customer-facing Studio 3D-only. Do not restore 2D Pattern or Split navigation/workspaces.
- Customers design directly on the 3D garment; artwork must remain attached to the model surface as the camera rotates.
- Shoulder, sleeve, armhole, rounded-surface, and UV-seam behavior matters. Never claim seamless cross-seam placement without testing it.
- Image and text interactions should feel direct and repeatable. Numeric inspector controls may supplement direct manipulation but must not be the only practical way to position or transform artwork.
- Preserve `DesignProject`, existing saved projects, image references, user changes, and source/preview assets.
- Never claim an interaction works without actual browser verification. Clearly distinguish code that exists from behavior verified in the real Studio.
