import { Bike } from "lucide-react";
import { price } from "../food/format";
import { VegMark } from "../food/veg-mark";

/**
 * Shows the one idea a visitor needs: change the order and the old yes stops counting. The dish,
 * restaurant and prices are real catalogue rows (D0001 at R001).
 */
export function SampleTicket() {
  return (
    <figure className="relative mx-auto w-full max-w-sm">
      <div aria-hidden="true">
        <div className="-rotate-3 translate-y-3 drop-shadow-[0_8px_14px_oklch(0.18_0.04_158/0.45)]">
          <div className="perforated relative bg-canary px-5 pt-6 pb-36 text-carbon">
            <TicketHead />
            <Line quantity={5} amount={1715} />
            <p className="-rotate-6 absolute top-[6.6rem] left-1/2 -translate-x-1/2 rounded-md border-[3px] border-danger px-3 py-1 font-bold text-2xl text-danger uppercase tracking-wide">
              Void
            </p>
          </div>
        </div>
        <div className="-mt-[5.5rem] rotate-1 drop-shadow-[0_8px_14px_oklch(0.18_0.04_158/0.45)]">
          <div className="perforated bg-pink px-5 pt-6 pb-7 text-carbon">
            <TicketHead />
            <Line quantity={6} amount={2058} />
            <div className="numeric mt-4 flex items-baseline justify-between border-carbon/70 border-t pt-3">
              <span className="font-semibold">Total</span>
              <span className="font-bold text-2xl leading-none">{price(2058)}</span>
            </div>
            <p className="mt-4 inline-block -rotate-2 rounded-md border-2 border-carbon px-2.5 py-1 font-bold text-sm uppercase tracking-wide">
              One more yes
            </p>
          </div>
        </div>
      </div>
      <figcaption className="mt-7 text-leaf-200 leading-snug">
        “Make it six” voids the first quote. Above ₹2,000, Genie asks a second time.
      </figcaption>
    </figure>
  );
}

function TicketHead() {
  return (
    <div className="mb-4 flex items-baseline justify-between border-carbon/70 border-b-2 pb-2.5">
      <span className="font-semibold text-xl leading-tight">Chaat Hub 1</span>
      <span className="numeric narrow inline-flex items-center gap-1.5 font-semibold">
        <Bike size={17} /> 31 min
      </span>
    </div>
  );
}

function Line({ quantity, amount }: { quantity: number; amount: number }) {
  return (
    <div className="flex items-start gap-3 leading-snug">
      <VegMark type="veg" className="mt-0.5" />
      <span className="flex-1">
        <span className="numeric font-semibold">{quantity} ×</span> Mysore Masala Dosa
      </span>
      <span className="numeric font-semibold">{price(amount)}</span>
    </div>
  );
}
