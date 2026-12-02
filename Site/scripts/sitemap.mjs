// Keeps the sitemap in the plain sitemaps.org format: <url>, <loc>, <lastmod> and nothing else.
//
// Pressroom annotates every entry with `<xhtml:link rel="alternate" hreflang="…">` so a sitemap can
// carry the language variants. That markup is Google's sitemap extension and it is valid XML, but a
// browser's XML viewer stops pretty-printing any document that contains an element in the XHTML
// namespace, so the file opens as a wall of URLs instead of a tree. The same variants are already in
// every page's `<head>`, and Google says using both at once brings nothing, so the site keeps the
// core protocol only and this script drops the extension after `pressroom build`.
//
// `lastmod` comes from `lastUpdated: true` in the site config, which reads each file's last commit;
// the Pages workflow has to check out the full history for that to have a date.
import {readFileSync, writeFileSync} from "node:fs";
import {join} from "node:path";

const file = join(process.cwd(), "docs", ".pressroom", "dist", "sitemap.xml");

/** `<loc>` first, then `<lastmod>`, then the two optional hints the sitemaps.org sample shows. */
function entry(block) {
    const loc = /<loc>([\s\S]*?)<\/loc>/.exec(block)?.[1].trim();
    if (!loc) throw new Error("A <url> entry has no <loc>.");

    const lastmod = /<lastmod>([\s\S]*?)<\/lastmod>/.exec(block)?.[1].trim();
    const lines = [`      <loc>${loc}</loc>`];

    if (lastmod) lines.push(`      <lastmod>${lastmod}</lastmod>`);

    // The sample's own values. Google ignores both tags, so they stay uniform instead of pretending
    // that one page matters more than another.
    lines.push("      <changefreq>monthly</changefreq>", "      <priority>0.8</priority>");

    return `   <url>\n${lines.join("\n")}\n   </url>`;
}

const source = readFileSync(file, "utf8");
const entries = [...source.matchAll(/<url>([\s\S]*?)<\/url>/g)].map((match) => entry(match[1]));

if (entries.length === 0) throw new Error(`No <url> entry in ${file}.`);

writeFileSync(file, `<?xml version="1.0" encoding="UTF-8"?>\n` +
    `<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n` +
    `${entries.join("\n")}\n` +
    `</urlset>\n`, "utf8");

console.log(`sitemap: ${entries.length} URL(s), plain sitemaps.org format`);
