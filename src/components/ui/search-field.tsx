import type { ComponentProps } from "react";
import { Search } from "lucide-react";
import { cn } from "@/lib/utils";

type SearchFieldProps = Omit<ComponentProps<"input">, "type" | "size" | "className"> & {
  "aria-label": string;
  compact?: boolean;
  className?: string;
  inputClassName?: string;
};

/** Native search input; filtering, debounce and result announcements belong to the caller. */
export function SearchField({ compact = false, className, inputClassName, ...props }: SearchFieldProps) {
  return (
    <label className={cn("ep-search-field", className)} data-compact={compact || undefined}>
      <Search aria-hidden="true" />
      <input {...props} type="search" data-slot="search-input" className={inputClassName} />
    </label>
  );
}
