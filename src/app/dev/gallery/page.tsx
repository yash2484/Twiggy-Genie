import { notFound } from "next/navigation";
import { ChangeDemo } from "./change-demo";
import { TicketGallery } from "./ticket-gallery";

/** Every ticket state side by side, for design review. Development only. */
export default function GalleryPage() {
  if (process.env.NODE_ENV === "production") notFound();
  return (
    <>
      <ChangeDemo />
      <TicketGallery />
    </>
  );
}
