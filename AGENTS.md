# Homepage Editor agent handoff

This is the `rumlak/homepage-editor` fork. Continue visual layout work on `home-lab-visual-layout`, which builds on the Home Lab changes in `home-lab`. The editor manages the Homepage configuration. The dashboard itself is rendered by gethomepage/homepage.

## What shipped

- **Settings → Layout** lists top-level groups from the existing `settings.yaml` layout and from `services.yaml` and `bookmarks.yaml`. It supports drag reordering, move buttons, tab assignment, and common display settings. **YAML & docs** remains available for advanced layouts.
- The tab field is a real dropdown. Every editable group offers **All tabs**, the distinct tab names currently assigned in the layout, and **Add new…**. The current assignment is preselected. New names become available across the editor as soon as they are assigned. Reopening Layout reads the latest `settings.yaml` when there is no unsaved settings draft.
- The main implementation is in `public/layout.js`. `public/views.js` switches between Layout and YAML & docs, `public/style.css` styles the controls, and `public/store.js` handles drafts and **Review & Save**.

## Why it works this way

- The first implementation used a text input with browser suggestions. A group with a populated tab field generally showed only its current match. Kiosk exposed the wider list when its field was blank. A dropdown makes the complete list available in either state and keeps **Add new…** explicit.
- **All tabs** removes that group's `tab` key. Homepage treats groups without a tab assignment as shared across tabs. A new tab exists once a group is assigned its name. Use tab assignments in the current YAML document as the source of available names so changes from YAML editing appear in Layout too.
- Layout changes edit the YAML document and flow through the existing draft, diff, and save controls. Preserve both supported layout formats (mapping and list of single-group mappings), preserve unrelated YAML and comments, and keep the current group order when adding an option to a group without a layout entry. Refresh settings only when clean so reopening the view does not discard unsaved edits.

## Deployment and verification

- As of December 7, 2026, the RV Dockhand stack `homepage-editor` was rebuilt from `fac0de0c7a84764f2b52822ea85770b949be2f43`. Its Compose `build.context` points to the fork and is pinned to a full Git commit SHA. The previous pin was `8ae5e3fdd94945eebbdad8b233a4096db884b4dd`. A rebuild alone kept using that older revision, so the browser still showed the old input.
- To ship another code change, update the stack's `build.context` pin to the intended commit, redeploy with **Build images** enabled, then reload the editor and verify **Settings → Layout**. This handoff file requires no redeploy.
- The live editor showed **All tabs**, **Overview**, **Media**, **Direct Access**, and **Add new…** after deployment. Opening **Add new…** and cancelling preserved the existing selection and left **Review & Save** disabled. Assignment, draft preservation, and YAML reload were also checked with simulated inputs. The live check did not write dashboard configuration.
