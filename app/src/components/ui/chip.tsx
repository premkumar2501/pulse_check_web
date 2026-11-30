import type { HTMLAttributes } from "react";

type ChipProps = HTMLAttributes<HTMLDivElement>;

const Chip = ({ children, className = "", ...props }: ChipProps) => {
  return (
    <div {...props} className={`text-xs py-1 px-2 w-fit rounded-sm ${className}`}>
      {children}
    </div>
  );
};

export default Chip;
