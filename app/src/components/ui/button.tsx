import type { ButtonHTMLAttributes } from "react";

type ButtonVariant = "contained" | "outlined" | "disabled" | "canceled";
type ButtonSize = "xl" | "lg" | "md" | "sm";

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
}

const variantClasses: Record<ButtonVariant, string> = {
  contained: "bg-primary text-white hover:bg-primary/90",
  outlined:
    "border border-primary bg-transparent text-primary hover:bg-primary/10",
  disabled: "cursor-not-allowed bg-gray-200 text-gray-500",
  canceled:
    "border border-gray-300 bg-transparent text-gray-700 hover:bg-gray-100",
};

const sizeClasses: Record<ButtonSize, string> = {
  xl: "px-6 py-3 text-xl",
  lg: "px-5 py-2.5 text-lg",
  md: "px-4 py-2 text-base",
  sm: "px-3 py-1.5 text-sm",
};

export const Button = ({
  variant = "contained",
  size = "md",
  disabled = false,
  type = "button",
  className = "",
  children,
  ...props
}: ButtonProps) => {
  const isDisabled = disabled || variant === "disabled";

  return (
    <button
      type={type}
      disabled={isDisabled}
      className={`inline-flex items-center justify-center rounded-md font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:cursor-not-allowed disabled:opacity-60 ${variantClasses[variant]} ${sizeClasses[size]} ${className}`}
      {...props}
    >
      {children}
    </button>
  );
};
