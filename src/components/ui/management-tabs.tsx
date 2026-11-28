"use client";
import type { LucideIcon } from "lucide-react";

export type ManagementStep<T extends string | number> = {
  id: T;
  label: string;
  icon: LucideIcon;
  description?: string;
  disabled?: boolean;
};

/** Shared, non-linear work navigation. Numbers indicate order, not completion. */
export function ManagementTabs<T extends string | number>({
  items, value, onChange, label, disabled = false,
}: {
  items: readonly ManagementStep<T>[];
  value: T;
  onChange: (id: T) => void;
  label: string;
  disabled?: boolean;
}) {
  return (
    <nav className="ep-management-tabs no-print" aria-label={label} data-arrow-axis="horizontal">
      {items.map((item, index) => {
        const Icon = item.icon;
        return <button key={item.id} type="button"
          aria-current={value === item.id ? "step" : undefined}
          disabled={disabled || item.disabled}
          title={item.description}
          onClick={() => onChange(item.id)}>
          <Icon size={16} aria-hidden="true" />
          <span>{index + 1}. {item.label}</span>
        </button>;
      })}
    </nav>
  );
}
