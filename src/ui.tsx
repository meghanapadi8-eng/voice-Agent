import type { ButtonHTMLAttributes, HTMLAttributes, PropsWithChildren } from "react";
import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...values: ClassValue[]) {
  return twMerge(clsx(values));
}

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: "primary" | "secondary" | "ghost";
  size?: "default" | "sm";
};

export function Button({
  className,
  variant = "primary",
  size = "default",
  ...props
}: ButtonProps) {
  const variants = {
    primary: "bg-leaf-700 text-white shadow-sm hover:bg-leaf-900 focus-visible:ring-leaf-500",
    secondary: "border border-black/10 bg-white text-ink hover:bg-leaf-50 focus-visible:ring-leaf-500",
    ghost: "text-muted hover:bg-black/5 hover:text-ink focus-visible:ring-leaf-500",
  };
  const sizes = {
    default: "min-h-11 px-5 py-2.5 text-sm",
    sm: "min-h-9 px-3.5 py-2 text-xs",
  };
  return (
    <button
      className={cn(
        "inline-flex items-center justify-center gap-2 rounded-xl font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 disabled:pointer-events-none disabled:opacity-50",
        variants[variant],
        sizes[size],
        className,
      )}
      {...props}
    />
  );
}

export function Card({ children, className, ...props }: PropsWithChildren<HTMLAttributes<HTMLElement>>) {
  return (
    <section className={cn("rounded-3xl border border-[#e7eae2] bg-white shadow-card", className)} {...props}>
      {children}
    </section>
  );
}
