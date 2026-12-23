import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { AdminListMobileBar } from "./AdminListMobileBar";
import { AdminDataTable, type DataColumn } from "./AdminDataTable";

type Row = { id: string; name: string };
const ROWS: Row[] = [
  { id: "a", name: "山田農園" },
  { id: "b", name: "田中商店" },
];
const COLUMNS: DataColumn<Row>[] = [{ key: "name", header: "店舗", sortKey: "name", render: (r) => r.name }];

function Harness({ onSort }: { onSort: (key: string) => void }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <AdminListMobileBar
        selectAll={{ checked: false, onChange: () => {} }}
        countLabel="2件"
        sort={{ options: [{ value: "name", label: "店舗" }, { value: "date", label: "登録日" }], value: "name", direction: "asc", onSort }}
        filtersOpen={open}
        onToggleFilters={() => setOpen((v) => !v)}
        filtersId="extra"
        activeFilterCount={1}
      />
      <div id="extra" hidden={!open}>副フィルター</div>
    </>
  );
}

describe("AdminListMobileBar", () => {
  it("閉じているときは1段だけ。開くと並び順が出て、開閉ボタンは状態を伝える", () => {
    const onSort = vi.fn();
    render(<Harness onSort={onSort} />);
    const toggle = screen.getByRole("button", { name: /絞り込み・並び順/ });
    expect(toggle.getAttribute("aria-expanded")).toBe("false");
    expect(toggle.textContent).toContain("1");
    // 閉じているときは並び順の段を隠す（hidden 属性は flex クラスに負けるので、クラスで隠していること）
    const panel = () => screen.getByRole("combobox", { name: "並び順" }).parentElement!;
    expect(panel().className.split(/\s+/)).toContain("hidden");
    expect(panel().className.split(/\s+/)).not.toContain("flex");

    fireEvent.click(toggle);
    expect(toggle.getAttribute("aria-expanded")).toBe("true");
    expect(panel().className.split(/\s+/)).toContain("flex");
    fireEvent.change(screen.getByRole("combobox", { name: "並び順" }), { target: { value: "date" } });
    expect(onSort).toHaveBeenLastCalledWith("date");
    // 向きのボタンは同じ列をもう一度渡して反転させる
    fireEvent.click(screen.getByRole("button", { name: /昇順/ }));
    expect(onSort).toHaveBeenLastCalledWith("name");
  });
});

describe("AdminDataTable（スマホ幅のカード一覧）", () => {
  it("fillHeight でも、スマホの一覧は自分の中でスクロールしない（画面全体を1つのスクロールにする）", () => {
    render(
      <AdminDataTable
        rows={ROWS}
        getRowId={(r) => r.id}
        columns={COLUMNS}
        fillHeight
        mobileLayout="list"
        mobileCard={(r) => <span>{`カード ${r.name}`}</span>}
      />
    );
    const list = screen.getByText("カード 山田農園").closest("ul")!.parentElement!;
    expect(list.className).toContain("sm:hidden");
    expect(list.className).not.toMatch(/overflow-(y-)?auto|overflow-y-scroll|max-h-|(^|\s)h-\[/);
  });
});
