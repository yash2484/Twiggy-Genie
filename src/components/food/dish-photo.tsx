"use client";

import { Soup } from "lucide-react";
import Image from "next/image";
import { useState } from "react";
import { cn } from "../ui/cn";
import photos from "./photos.json";
import { baseDishName } from "./words";

const FILES: Record<string, { file: string }> = photos;

export const hasPhoto = (name: string) => baseDishName(name) in FILES;

/** Decorative: the dish name is always next to it, and it shows the kind of dish, not this kitchen's. */
export function DishPhoto({
  name,
  muted,
  sizes = "144px",
  className,
}: {
  name: string;
  muted?: boolean;
  /** How wide it is drawn, for the browser to pick a file. */
  sizes?: string;
  className?: string;
}) {
  const photo = FILES[baseDishName(name)];
  const [failed, setFailed] = useState(false);
  return (
    <div className={cn("relative overflow-hidden rounded-panel bg-leaf-100", className)}>
      {photo && !failed ? (
        <Image
          src={`/dishes/${photo.file}`}
          alt=""
          fill
          sizes={sizes}
          // Also hears of a photo that failed before React was ready: next/image then asks again.
          onError={() => setFailed(true)}
          className={cn("object-cover", muted && "opacity-55 grayscale")}
        />
      ) : (
        <Soup aria-hidden className="absolute inset-0 m-auto size-8 text-leaf-700/45" />
      )}
    </div>
  );
}
