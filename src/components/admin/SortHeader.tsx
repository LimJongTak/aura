import { ArrowDown, ArrowUp, ArrowUpDown } from "lucide-react";
import { cn } from "@/lib/utils/cn";

export type SortDir = "asc" | "desc";
export interface SortState<K extends string> {
  key: K;
  dir: SortDir;
}

/** 같은 머리글을 다시 누르면 방향만 뒤집고, 다른 머리글이면 그 기준의 처음 방향(firstDir)부터 시작한다. */
export function nextSort<K extends string>(prev: SortState<K>, key: K, firstDir: Record<K, SortDir>): SortState<K> {
  return prev.key === key ? { key, dir: prev.dir === "asc" ? "desc" : "asc" } : { key, dir: firstDir[key] };
}

/** 눌러서 정렬하는 표 머리글 — 지금 정렬 기준이면 방향 화살표를 진하게 보여준다. */
export function SortHeader<K extends string>({
  label,
  sortKey,
  sort,
  onSort,
  className,
  align = "left",
}: {
  label: string;
  sortKey: K;
  sort: SortState<K>;
  onSort: (key: K) => void;
  className?: string;
  align?: "left" | "center" | "right";
}) {
  const active = sort.key === sortKey;
  const Icon = !active ? ArrowUpDown : sort.dir === "asc" ? ArrowUp : ArrowDown;
  return (
    <th
      className={cn("px-4 py-3 font-semibold", align === "center" && "text-center", align === "right" && "text-right", className)}
      aria-sort={active ? (sort.dir === "asc" ? "ascending" : "descending") : "none"}
    >
      <button
        type="button"
        onClick={() => onSort(sortKey)}
        className={cn("inline-flex items-center gap-1 whitespace-nowrap transition hover:text-primary", active && "text-primary")}
      >
        {label}
        <Icon size={12} className={active ? "" : "opacity-40"} />
      </button>
    </th>
  );
}
