/** The scripts page: every `.lua` file the repository ships, with the link that installs it. */
import React, {useState} from "react";
import {useCopy, useSiteData} from "@t2penbix99wcoxkv3a4g/pressroom/client";

interface Entry {
    name: string;
    description: string;
    source: string;
    install: string;
}

export default function Scripts() {
    const copy = useCopy();
    const page = (copy.scripts ?? {}) as Record<string, string>;
    const entries = useSiteData<Entry[]>("scripts") ?? [];
    const scheme = useSiteData<string>("scheme") ?? "";
    const [copied, setCopied] = useState("");

    const copyUrl = (entry: Entry) => {
        void navigator.clipboard.writeText(entry.source);
        setCopied(entry.name);
        window.setTimeout(() => setCopied(""), 1500);
    };

    return (
        <>
            <p>{(page.subtitle ?? "").replace("{scheme}", scheme)}</p>

            <div className="pr-grid">
                {entries.map((entry) => (
                    <article className="pr-card" key={entry.name}>
                        <h3>{entry.name}</h3>
                        <p>{entry.description}</p>
                        <p className="pr-script__actions">
                            <a className="pr-button pr-button--primary" href={entry.install}>
                                {page.install ?? "Install"}
                            </a>
                            <button className="pr-button" type="button" onClick={() => copyUrl(entry)}>
                                {copied === entry.name ? page.copied ?? "Copied" : page.copy ?? "Copy URL"}
                            </button>
                        </p>
                    </article>
                ))}
            </div>
        </>
    );
}
