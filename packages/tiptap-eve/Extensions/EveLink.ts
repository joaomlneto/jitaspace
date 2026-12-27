"use client";

// Named, not default: see the note in ../index.ts.
import { Link as TipTapLink } from "@tiptap/extension-link";

const Link = TipTapLink.configure({ openOnClick: false });

// TipTap 3 uses linkifyjs v4, whose registerCustomProtocol() rejects any scheme
// that is not all-lowercase (RFC 3986). EVE's schemes are camelCase
// (warReport:, joinChannel:, …), so the names registered here MUST be lowercase
// or the editor throws at construction.
//
// This only affects scheme *registration*. linkifyjs's isAllowedUri() matches
// schemes case-insensitively, so a camelCase href in mail content
// (<a href="warReport:42">) is still recognised and preserved verbatim by
// TipTap. That is why renderEveHref (./eveHref) and the click handlers in
// MailMessageViewer match the original camelCase scheme names: the hrefs flowing
// through the editor are never lowercased.
export const EveLink = Link.configure({
  protocols: [
    "showinfo",
    "warreport",
    "killreport",
    "recruitmentad",
    "contract",
    "joinchannel",
    "helppointer",
    "shipskinlisting",
    "fitting",
    "localsvc",
    "opportunity",
    "careerprogramnode",
    "fleet",
    "bookmarkfolder",
  ],
});
