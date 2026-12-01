/**
 * The site's own theme file. It is optional: a project that only has Markdown does not need one.
 *
 * - `pages` registers a route per entry, at `/<language>/<key>/`.
 * - `icons` supplies the glyphs the home page's cards draw.
 */
import Scripts from "./Scripts.tsx";
import {icons} from "./icons.tsx";

export default {
    pages: {
        scripts: Scripts,
    },

    icons,
};
