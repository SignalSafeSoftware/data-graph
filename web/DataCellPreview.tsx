import { useId, useLayoutEffect, useRef, useState } from "react";
import { CloseButton, Modal } from "react-bootstrap";

export function DataCellPreview({
  value,
  name,
  reference,
}: Readonly<{
  value: string | null;
  name: string;
  reference?: {
    tableId: string;
    label: string;
    open: (tableId: string) => void;
  };
}>) {
  const [open, setOpen] = useState(false);
  const [overflowing, setOverflowing] = useState(false);
  const container = useRef<HTMLSpanElement>(null);
  const content = useRef<HTMLSpanElement>(null);
  let text = value ?? "NULL";
  if (value === "") text = "(empty)";
  useLayoutEffect(() => {
    const element = container.current;
    const measure = () => {
      const width = container.current?.clientWidth ?? 0;
      const contentWidth = content.current?.getBoundingClientRect().width ?? 0;
      setOverflowing(width > 0 && contentWidth > width);
    };
    measure();
    const observer = new ResizeObserver(measure);
    if (element) observer.observe(element);
    return () => observer.disconnect();
  }, [text]);
  return (
    <span ref={container} className="data-cell-preview">
      <span className="data-cell-summary">
        {reference && value !== null ? (
          <a
            href={`#table/${encodeURIComponent(reference.tableId)}`}
            title={`Open ${reference.label} table`}
            onClick={(event) => {
              event.preventDefault();
              reference.open(reference.tableId);
            }}
          >
            <span ref={content}>{text}</span>
          </a>
        ) : (
          <span ref={content}>{text}</span>
        )}
      </span>
      {overflowing && value !== null && value !== "" && (
        <button
          type="button"
          className="data-cell-preview-button"
          aria-label={`Preview ${name}`}
          title={`Preview ${name}`}
          onClick={() => setOpen(true)}
        >
          <i className="bi bi-eye" aria-hidden="true" />
        </button>
      )}
      {open && (
        <ValuePreview name={name} value={text} onClose={() => setOpen(false)} />
      )}
    </span>
  );
}

function ValuePreview({
  name,
  value,
  onClose,
}: Readonly<{
  name: string;
  value: string;
  onClose: () => void;
}>) {
  const titleId = useId();
  let content = value;
  try {
    const parsed: unknown = JSON.parse(value);
    content = JSON.stringify(parsed, null, 2);
  } catch {
    // Plain text values retain their original contents.
  }
  return (
    <Modal
      show
      onHide={onClose}
      size="lg"
      className="data-value-preview"
      aria-labelledby={titleId}
    >
      <Modal.Header>
        <Modal.Title as="h3" id={titleId}>
          {name}
        </Modal.Title>
        <CloseButton autoFocus aria-label="Close preview" onClick={onClose} />
      </Modal.Header>
      <Modal.Body>
        <pre>{content}</pre>
      </Modal.Body>
    </Modal>
  );
}
