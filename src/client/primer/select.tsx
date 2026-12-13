import type { ComponentProps } from "react"

export type SelectProps = Omit<ComponentProps<"select">, "multiple" | "size">

export function Select({ className = "", ...props }: SelectProps) {
  return <select {...props} className={`primer-input primer-select ${className}`.trim()} />
}
