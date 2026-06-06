import { clsx } from "clsx"
import type { InputHTMLAttributes, SelectHTMLAttributes, TextareaHTMLAttributes } from "react"

export function Input(props: InputHTMLAttributes<HTMLInputElement>) {
  return (
    <input
      {...props}
      className={clsx(
        "h-9 w-full rounded-md border border-line bg-white px-3 text-sm outline-none transition placeholder:text-ink/15 focus:border-moss focus:ring-2 focus:ring-moss/15",
        props.className
      )}
    />
  )
}

export function Select(props: SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select
      {...props}
      className={clsx(
        "h-9 w-full rounded-md border border-line bg-white px-3 text-sm outline-none transition focus:border-moss focus:ring-2 focus:ring-moss/15",
        props.className
      )}
    />
  )
}

export function Textarea(props: TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return (
    <textarea
      {...props}
      className={clsx(
        "min-h-28 w-full rounded-md border border-line bg-white px-3 py-2 text-sm outline-none transition placeholder:text-ink/15 focus:border-moss focus:ring-2 focus:ring-moss/15",
        props.className
      )}
    />
  )
}
