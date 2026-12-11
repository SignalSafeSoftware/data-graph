import type { ReactNode } from "react";
import { Accordion } from "react-bootstrap";
import { EditorPanel } from "@signalsafe/content-editor-react/EditorPanel";
export function InspectorFrame({
  children,
  identity,
}: Readonly<{
  children: ReactNode;
  identity: string;
}>) {
  return (
    <aside
      className="content-editor-inspector database-editor-inspector"
      aria-label="Properties inspector"
    >
      <EditorPanel
        title="Editor"
        label="Editor"
        fields={false}
        className="inspector-items-panel"
      >
        <Accordion key={identity} defaultActiveKey="properties" flush>
          {children}
        </Accordion>
      </EditorPanel>
    </aside>
  );
}
