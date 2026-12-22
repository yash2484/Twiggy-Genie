import type { Metadata } from "next";
import Image from "next/image";
import { AccountPage } from "@/components/account/account-page";
import photos from "@/components/food/photos.json";

export const metadata: Metadata = { title: "Photo credits" };

const LINK = "underline underline-offset-4 hover:text-ink";

export default function CreditsPage() {
  const credits = Object.entries(photos).sort(([a], [b]) => a.localeCompare(b));

  return (
    <AccountPage wide>
      <h1 className="text-3xl">Photo credits</h1>
      <p className="mt-3 text-ink-soft">
        Each photo shows the kind of dish, not a particular kitchen's plate. We cropped and resized
        them, and softened a few slightly to keep the files small. Each edited copy is offered under
        the same licence as its original.
      </p>
      <ul className="mt-8 border-line border-t">
        {credits.map(([dish, photo]) => (
          <li key={dish} className="flex gap-4 border-line border-b py-4">
            <Image
              src={`/dishes/${photo.file}`}
              alt=""
              width={56}
              height={56}
              className="size-14 shrink-0 rounded-control object-cover"
            />
            <div className="wrap-anywhere min-w-0 text-sm">
              <h2 className="text-base">{dish}</h2>
              <p className="text-ink-soft">
                {photo.title} by {photo.author}
              </p>
              <p className="text-ink-soft">
                <a href={photo.licenseUrl} className={LINK}>
                  {photo.license}
                </a>
                {" · "}
                <a href={photo.source} className={LINK}>
                  Source<span className="sr-only"> for {dish}</span>
                </a>
              </p>
            </div>
          </li>
        ))}
      </ul>
    </AccountPage>
  );
}
