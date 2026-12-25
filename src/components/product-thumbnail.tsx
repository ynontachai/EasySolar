"use client";

import Image from "next/image";
import { ImageIcon } from "lucide-react";
import { useState } from "react";

export function ProductThumbnail({ src, alt = "" }: { src: string | null; alt?: string }) {
  const [failedSrc, setFailedSrc] = useState<string | null>(null);

  return (
    <span className="product-thumbnail">
      {src && src !== failedSrc ? (
        <Image alt={alt} fill sizes="48px" src={src} unoptimized onError={() => setFailedSrc(src)} />
      ) : (
        <ImageIcon aria-hidden="true" size={17} />
      )}
    </span>
  );
}
