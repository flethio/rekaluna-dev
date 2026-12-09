import { createContext, useContext } from "react";
import { useStore } from "./store";
import type { Snapshot } from "../doc/design";
import type { EditorState } from "./session";
import { EditorSession } from "./session";

export const EditorContext = createContext<EditorSession | null>(null);

export function useEditor(): EditorSession {
  const editor = useContext(EditorContext);
  if (!editor) throw new Error("useEditor must be rendered inside EditorContext");
  return editor;
}

export function useDoc<S>(selector: (snapshot: Snapshot) => S): S {
  const editor = useEditor();
  return useStore(editor.doc, selector);
}

export function useUI<S>(selector: (state: EditorState) => S): S {
  const editor = useEditor();
  return useStore(editor.ui, selector);
}
