import { Minus, Plus, Trash2 } from "lucide-react";
import { MAX_QUANTITY_PER_DISH } from "@/contract/tools";
import { cn } from "./cn";

interface StepperProps {
  /** Read out with each button, e.g. "Masala Dosa (Regular)". */
  itemName: string;
  quantity: number;
  onChange: (quantity: number) => void;
  disabled?: boolean;
  tone?: "leaf" | "carbon";
}

const TONES = {
  leaf: "border-leaf-700 bg-surface text-leaf-800 [&_button:hover]:bg-leaf-100",
  carbon: "border-carbon/45 text-carbon [&_button:hover]:bg-carbon/10",
} as const;

export function Stepper({ itemName, quantity, onChange, disabled, tone = "leaf" }: StepperProps) {
  const button =
    "grid size-9 place-items-center transition-colors disabled:opacity-40 disabled:cursor-not-allowed first:rounded-l-[inherit] last:rounded-r-[inherit]";
  return (
    <fieldset
      disabled={disabled}
      className={cn("inline-flex items-center rounded-control border font-semibold", TONES[tone])}
    >
      <legend className="sr-only">Quantity of {itemName}</legend>
      <button
        type="button"
        className={button}
        onClick={() => onChange(quantity - 1)}
        aria-label={quantity === 1 ? `Remove ${itemName}` : `One less ${itemName}`}
      >
        {quantity === 1 ? <Trash2 aria-hidden size={15} /> : <Minus aria-hidden size={16} />}
      </button>
      <output className="numeric min-w-6 text-center text-base leading-none">{quantity}</output>
      <button
        type="button"
        className={button}
        disabled={quantity >= MAX_QUANTITY_PER_DISH}
        onClick={() => onChange(quantity + 1)}
        aria-label={`One more ${itemName}`}
      >
        <Plus aria-hidden size={16} />
      </button>
    </fieldset>
  );
}
