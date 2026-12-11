import type { ReactNode } from "react";
import { Accordion } from "react-bootstrap";

export function InspectorAccordionItem({
  title,
  eventKey = title,
  children,
  fields = true,
  label,
}: Readonly<{
  title: string;
  eventKey?: string;
  children: ReactNode;
  fields?: boolean;
  label?: string;
}>) {
  return (
    <Accordion.Item eventKey={eventKey}>
      <Accordion.Header>{title}</Accordion.Header>
      <Accordion.Body
        className={fields ? "editor-panel-fields" : ""}
        aria-label={label}
      >
        {children}
      </Accordion.Body>
    </Accordion.Item>
  );
}
