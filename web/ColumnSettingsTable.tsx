import { useLayoutEffect, useRef, useState } from "react";
import { StaticTable } from "@signalsafe/data-table/StaticTable";
import { TableThemeProvider } from "@signalsafe/data-table/TableThemeProvider";
import { COMPACT_TABLE_THEME } from "./tableViewPreferences.js";
import { reorderColumns, useColumnOrder } from "./ColumnOrderGrip.js";
import type { ColumnSetting } from "./columnSettings.js";
export function ColumnSettingsTable({
  columns,
  onChange,
}: Readonly<{
  columns: ColumnSetting[];
  onChange: (columns: ColumnSetting[]) => void;
}>) {
  const container = useRef<HTMLDivElement>(null);
  const [nameWidth, setNameWidth] = useState(0);
  useLayoutEffect(() => {
    const cells =
      container.current?.querySelectorAll<HTMLElement>(".column-name-text");
    if (!cells?.length) return;
    const measure = () => {
      const firstCell = cells[0]?.parentElement;
      if (!firstCell) return;
      const style = getComputedStyle(firstCell);
      const padding =
        Number.parseFloat(style.paddingLeft) +
        Number.parseFloat(style.paddingRight);
      setNameWidth(
        Math.ceil(
          Math.max(
            ...Array.from(cells, (cell) => cell.getBoundingClientRect().width),
          ) + padding,
        ),
      );
    };
    measure();
    const observer = new ResizeObserver(measure);
    cells.forEach((cell) => observer.observe(cell));
    return () => observer.disconnect();
  }, [columns]);
  const order = useColumnOrder(columns, (source, target) =>
    onChange(reorderColumns(columns, source, target)),
  );
  const shown = columns.filter((column) => column.shown).length;
  const update = (name: string, value: Partial<ColumnSetting>) =>
    onChange(
      columns.map((column) =>
        column.name === name ? { ...column, ...value } : column,
      ),
    );
  return (
    <div ref={container} className="column-settings-scroll">
      <TableThemeProvider theme={COMPACT_TABLE_THEME}>
        {order.feedback}
        <StaticTable
          className="column-settings-table data-table-subtle-controls"
          style={{ tableLayout: nameWidth ? "fixed" : "auto" }}
          aria-label="Data table column settings"
        >
          <colgroup>
            <col style={{ width: "calc(1em + 4px)" }} />
            <col style={{ width: "1.25em" }} />
            <col style={{ width: nameWidth || undefined }} />
            <col />
            <col />
          </colgroup>
          <thead>
            <tr>
              <th scope="col" className="column-order-cell">
                <span className="visually-hidden">Column order</span>
              </th>
              <th scope="col" className="column-visibility-cell">
                <input
                  type="checkbox"
                  aria-label="Select all columns"
                  title="Select all columns"
                  checked={columns.length > 0 && shown === columns.length}
                  ref={(input) => {
                    if (input)
                      input.indeterminate = shown > 0 && shown < columns.length;
                  }}
                  onChange={(event) =>
                    onChange(
                      columns.map((column) => ({
                        ...column,
                        shown: event.target.checked,
                      })),
                    )
                  }
                />
              </th>
              <th scope="col" className="column-name-cell">
                Name
              </th>
              <th scope="col" className="column-editable-cell">
                Alias
              </th>
              <th scope="col" className="column-editable-cell">
                Size
              </th>
            </tr>
          </thead>
          <tbody>
            {columns.map((column) => (
              <tr key={column.name} {...order.row(column.name)}>
                <td className="column-order-cell">{order.grip(column.name)}</td>
                <td className="column-visibility-cell">
                  <input
                    type="checkbox"
                    aria-label={`Show ${column.name}`}
                    checked={column.shown}
                    onChange={(event) =>
                      update(column.name, { shown: event.target.checked })
                    }
                  />
                </td>
                <th scope="row" className="column-name-cell">
                  <span className="column-name-text">{column.name}</span>
                </th>
                <td>
                  <input
                    className="form-control form-control-sm"
                    aria-label={`Alias for ${column.name}`}
                    maxLength={200}
                    placeholder={column.name}
                    value={column.alias}
                    onChange={(event) =>
                      update(column.name, { alias: event.target.value })
                    }
                  />
                </td>
                <td>
                  <div className="column-size-controls">
                    <select
                      className="form-select form-select-sm"
                      aria-label={`Size for ${column.name}`}
                      value={column.sizing}
                      onChange={(event) => {
                        const sizing = event.target.value;
                        if (
                          sizing === "auto" ||
                          sizing === "fixed" ||
                          sizing === "fill"
                        )
                          update(column.name, { sizing });
                      }}
                    >
                      <option value="auto">Autosize to content</option>
                      <option value="fill">Fill available width</option>
                      <option value="fixed">Fixed width</option>
                    </select>
                    {column.sizing === "fixed" && (
                      <label className="column-width-control">
                        <span className="visually-hidden">
                          Width for {column.name}
                        </span>
                        <input
                          className="form-control form-control-sm"
                          type="number"
                          min={40}
                          max={10000}
                          step={1}
                          aria-label={`Width for ${column.name}`}
                          value={column.width}
                          onChange={(event) => {
                            const width = event.target.valueAsNumber;
                            if (
                              Number.isFinite(width) &&
                              width >= 40 &&
                              width <= 10000
                            )
                              update(column.name, { width });
                          }}
                        />
                        <span>px</span>
                      </label>
                    )}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </StaticTable>
      </TableThemeProvider>
    </div>
  );
}
