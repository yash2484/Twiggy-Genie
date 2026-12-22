import { Soup } from "lucide-react";
import Image from "next/image";
import { cn } from "../ui/cn";
import photos from "./photos.json";
import { baseDishName } from "./words";

const FILES: Record<string, { file: string }> = photos;

/** Decorative: the dish name is always next to it, and it shows the kind of dish, not this kitchen's. */
export function DishPhoto({
  name,
  muted,
  className,
}: {
  name: string;
  muted?: boolean;
  className?: string;
}) {
  const photo = FILES[baseDishName(name)];
  return (
    <div className={cn("relative overflow-hidden rounded-panel bg-leaf-100", className)}>
      {photo ? (
        <Image
          src={`/dishes/${photo.file}`}
          alt=""
          fill
          sizes="144px"
          className={cn("object-cover", muted && "opacity-55 grayscale")}
        />
      ) : (
        <Soup aria-hidden className="absolute inset-0 m-auto size-8 text-leaf-700/45" />
      )}
    </div>
  );
}
