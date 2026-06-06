import { clsx } from "clsx"
import type { ButtonHTMLAttributes, ReactNode } from "react"

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: "primary" | "secondary" | "ghost" | "danger"
  icon?: ReactNode
}

export function Button({ className, variant = "secondary", icon, children, ...props }: ButtonProps) {
  return (
    <button
      className={clsx(
        "inline-flex h-9 items-center justify-center gap-2 rounded-md border px-3 text-sm font-medium transition",
        "focus:outline-none focus:ring-2 focus:ring-berry/30",
        variant === "primary" && "border-ink bg-ink text-white hover:bg-moss",
        variant === "secondary" && "border-line bg-white text-ink hover:border-moss hover:text-moss",
        variant === "ghost" && "border-transparent bg-transparent text-ink hover:bg-white",
        variant === "danger" && "border-berry bg-berry text-white hover:bg-ink",
        className
      )}
      {...props}
    >
      {icon}
      {children}
    </button>
  )
}
