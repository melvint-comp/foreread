# Foreread frontend

The interface for the workspace and for each desk's own page. Everything it needs is in this folder. It adds no package and calls no server of its own.

| Path | Holds |
|---|---|
| `tokens.css` | Every colour, type size, space and radius. Other files here state none, apart from breakpoints. |
| `api/client.js` | The only file that touches `app/`, `engine/`, `runtime/` or `ui/`. Views import from here. Typed with JSDoc and checked by `npx tsc -p frontend`. |
| `components/` | Buttons, fields, dialogs, consent, model settings, the question box. |
| `views/workspace/` | The draft, the desks beside it and their notes. |
| `views/desk/` | A venue's own page. |
| `assets/fonts/` | Geist, Newsreader and IBM Plex Mono, with their licences (SIL Open Font License 1.1). |
| `mount.mjs` | Copies the above into a built site and writes its `index.html`. |

`node frontend/tests/typing.mjs` types into the served site and checks that the draft gains exactly what was typed. `node frontend/tests/trust.mjs` checks that a changed model stays changed and that a question names the site it is about. The project's own browser tests run against this interface unchanged.

## Keyboard

Tab reaches every control. F8 goes to the next note and Shift+F8 to the previous one. Escape closes a dialog and counts as "no".

## Remove it

1. Delete the `frontend/` folder.
2. In `scripts/build.mjs`, delete these two lines:

   ```js
   import { mountApp } from "../frontend/mount.mjs";
   await mountApp(out);
   ```

3. In `kit/make-desk.mjs`, delete these two lines:

   ```js
   import { mountDesk } from "../frontend/mount.mjs";
     await mountDesk(out, { url, foreread });
   ```

4. Run `npm run build`. The earlier interface in `app/` and `kit/` is still there, and it comes back.
