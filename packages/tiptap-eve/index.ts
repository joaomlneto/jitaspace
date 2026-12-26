"use client";

import type { Editor, EditorOptions } from "@tiptap/react";
import type { DependencyList } from "react";
// Named imports only from @tiptap/*. Under Node, the CommonJS build gets the
// whole module object for a default import, and crashes on load.
import { HardBreak } from "@tiptap/extension-hard-break";
import { TextStyle } from "@tiptap/extension-text-style";
import { Underline } from "@tiptap/extension-underline";
import { useEditor } from "@tiptap/react";
import { StarterKit } from "@tiptap/starter-kit";

import { EveFontColor, EveLink } from "./Extensions";

// The extension set shared by every EVE rich-text editor. Exported so it can be
// exercised directly (e.g. `new Editor({ extensions: eveEditorExtensions })`)
// in tests without rendering the React hook — the parse→render round-trip is
// where bugs like a color-less <font> tag crashing renderHTML hide.
export const eveEditorExtensions = [
  // TipTap 3's StarterKit now bundles Link, Underline and HardBreak.
  // Disable them here so they don't collide with the customized versions
  // (EveLink, the standalone Underline, and the HardBreak below) we add.
  StarterKit.configure({
    link: false,
    underline: false,
    hardBreak: false,
  }),
  HardBreak.extend({
    addKeyboardShortcuts() {
      return {
        Enter: () => this.editor.commands.setHardBreak(),
      };
    },
  }),
  TextStyle,
  Underline,
  EveLink,
  EveFontColor,
];

// Returns `Editor | null`: with `immediatelyRender: false` (the default below)
// TipTap creates the editor in a post-mount effect, so it is `null` on the first
// render. TipTap's own `useEditor` overload only narrows to `Editor | null` for a
// *literal* `immediatelyRender: false`, but spreading `options` (whose
// `immediatelyRender` is `boolean`) widens it back to the non-null overload — so
// we state the nullable contract explicitly, forcing callers to guard `editor?.`.
export const useEveEditor = (
  options: Partial<EditorOptions> & {
    immediatelyRender?: boolean;
    shouldRerenderOnTransaction?: boolean;
  },
  deps?: DependencyList,
): Editor | null => {
  return useEditor(
    {
      // TipTap 3 auto-detects Next.js and, unless this is set explicitly,
      // returns `null` on the first render to avoid SSR hydration mismatches
      // (it creates the editor in an effect after mount). Make that the
      // explicit contract so it also holds outside Next, and so consumers
      // know to tolerate a `null` editor on the first render. Callers can
      // still override it via `options`.
      immediatelyRender: false,
      extensions: eveEditorExtensions,
      ...options,
    },
    deps,
  );
};

export * from "./Extensions";
export * from "./utils";
