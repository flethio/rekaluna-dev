import type { EditorTool } from "../engine/session";
import { useEditor, useUI } from "../engine/context";
import { Icon } from "../../../lib/icons";
import { useEditorCopy } from "./copy";

const tools: Array<{ id: EditorTool; label: "select" | "hand" | "text" | "rectangle" | "circle" | "line"; icon: string }> = [
  { id: "select", label: "select", icon: "edit" },
  { id: "hand", label: "hand", icon: "grip" },
  { id: "text", label: "text", icon: "edit" },
  { id: "rect", label: "rectangle", icon: "frame" },
  { id: "ellipse", label: "circle", icon: "circle-info" },
  { id: "line", label: "line", icon: "minus" },
];

export function ToolRail() {
  const editor = useEditor();
  const activeTool = useUI((state) => state.tool);
  const c = useEditorCopy();
  return (
    <nav className="editor-tool-rail" aria-label="Editor tools">
      {tools.map((tool) => (
        <button
          key={tool.id}
          type="button"
          className={`editor-tool-button ${activeTool === tool.id ? "is-active" : ""}`}
          aria-label={c(tool.label)}
          aria-pressed={activeTool === tool.id}
          title={c(tool.label)}
          onClick={() => editor.ui.set({ tool: tool.id, cropId: null, editingTextId: null })}
        >
          <Icon name={tool.icon} />
          <span>{c(tool.label)}</span>
        </button>
      ))}
      <span className="editor-tool-divider" />
      <button type="button" className="editor-tool-button" aria-label={c("frame")} title={c("frame")} onClick={() => editor.addImageFrame()}>
        <Icon name="frame" /><span>{c("frame")}</span>
      </button>
    </nav>
  );
}
