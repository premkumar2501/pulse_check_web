import React from "react";

interface TypographyProps extends React.HTMLAttributes<HTMLElement> {
  variant?: "h1" | "h2" | "h3" | "h4" | "h5" | "h6" | "p" | "span";
}

export default function Typography({    
  variant = "p",
  className = "",
  children,
  ...props
}: TypographyProps) {
  const Component = variant;
    const textStyle = {
        h1: "text-4xl font-bold text-heading"
    }
  return (
    <Component className={className} {...props}>
      {children}
    </Component>
  );
}
