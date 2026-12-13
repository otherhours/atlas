import type { ComponentProps } from "react"

export type ButtonProps = ComponentProps<"button"> & {
  variant?: "default" | "secondary" | "outline" | "ghost" | "link" | "destructive"
  size?: "small" | "base" | "large"
  loading?: boolean
}

export function Button({
  type = "button", variant = "default", size = "base", loading = false, className, ...props
}: ButtonProps) {
  const classes = [
    "primer-button",
    variant !== "default" && `primer-button-${variant}`,
    size !== "base" && `primer-button-${size}`,
    className,
  ]
  // Keep focus while pending, including when used as a menu trigger.
  const blocked = loading || props["aria-disabled"] === true || props["aria-disabled"] === "true"

  return (
    <button
      {...props}
      type={type}
      className={classes.filter(Boolean).join(" ")}
      aria-disabled={loading || props["aria-disabled"]}
      aria-busy={loading || props["aria-busy"]}
      onPointerDown={blocked ? undefined : props.onPointerDown}
      onKeyDown={blocked ? undefined : props.onKeyDown}
      onClick={blocked ? event => {
        event.preventDefault()
        event.stopPropagation()
      } : props.onClick}
    />
  )
}
