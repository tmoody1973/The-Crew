import React from "react";

import { PT } from "@/components/PT";

interface EyebrowProps {
  children: React.ReactNode;
  color?: string;
  style?: React.ComponentProps<typeof PT>["style"];
}

/** Small-caps Inter line that introduces every section / screen header. */
export function Eyebrow({ children, color, style }: EyebrowProps) {
  return (
    <PT preset="eyebrow" color={color} style={style}>
      {children}
    </PT>
  );
}
