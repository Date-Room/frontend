/**
 * Segmented tabs for the admin console — page tabs (Radix) and inline
 * filters (buttons). Styled via `.theme-admin` in index.css.
 */
import * as React from "react";
import { TabsList, TabsTrigger } from "@/components/ui/tabs";
import { cn } from "@/lib/utils";

const GRID_COLS: Record<number, string> = {
  2: "grid-cols-2",
  3: "grid-cols-3",
  4: "grid-cols-4",
  5: "grid-cols-5",
  6: "grid-cols-6",
};

export function AdminTabsList({
  columns,
  className,
  children,
  ...props
}: React.ComponentProps<typeof TabsList> & { columns?: number }) {
  return (
    <TabsList
      className={cn(
        "admin-tabs-list grid h-auto w-full gap-1 p-1",
        columns ? GRID_COLS[columns] : "grid-cols-2 sm:grid-cols-3",
        className,
      )}
      {...props}
    >
      {children}
    </TabsList>
  );
}

export function AdminTabsTrigger({ className, ...props }: React.ComponentProps<typeof TabsTrigger>) {
  return (
    <TabsTrigger
      className={cn(
        "admin-tabs-trigger min-h-9 rounded-md px-2 py-2 text-xs font-medium sm:px-3 sm:text-sm",
        className,
      )}
      {...props}
    />
  );
}

type FilterOption<T extends string> = { value: T; label: React.ReactNode };

export function AdminFilterTabs<T extends string>({
  value,
  onChange,
  options,
  "aria-label": ariaLabel,
  className,
}: {
  value: T;
  onChange: (next: T) => void;
  options: FilterOption<T>[];
  "aria-label"?: string;
  className?: string;
}) {
  return (
    <div className={cn("admin-filter-tabs", className)} role="tablist" aria-label={ariaLabel}>
      {options.map((o) => {
        const on = value === o.value;
        return (
          <button
            key={o.value}
            type="button"
            role="tab"
            aria-selected={on}
            onClick={() => onChange(o.value)}
            className={cn("admin-filter-tab", on && "admin-filter-tab-active")}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}