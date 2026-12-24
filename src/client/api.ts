import type { ErrorDetails } from "@/contract/errors";
import type { GroupCode, HostGroup, JoinedGroup, JoinInput, PickInput } from "@/contract/group";
import type { Cart, Order, Quote, ToolInput, ToolOutput } from "@/contract/tools";

export class ApiError extends Error {
  readonly code: string;
  readonly status: number;
  readonly details: ErrorDetails;

  constructor(status: number, code: string, message: string, details: ErrorDetails = {}) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    this.details = details;
  }

  /** We cannot tell whether the server acted, so the caller must check before trying again. */
  get outcomeUnknown(): boolean {
    return this.status === 0 || this.status >= 500;
  }
}

async function request<T>(
  path: string,
  body?: unknown,
  method = body ? "POST" : "GET",
): Promise<T> {
  let response: Response;
  try {
    response = await fetch(path, {
      method,
      headers: body ? { "content-type": "application/json" } : undefined,
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new ApiError(0, "OFFLINE", "We could not reach Twiggy. Check your connection.");
  }
  const payload = await response.json().catch(() => null);
  if (!response.ok) {
    const error = payload?.error;
    throw new ApiError(
      response.status,
      error?.code ?? "INTERNAL",
      error?.message ?? "Something went wrong on our side. Try again.",
      error?.details,
    );
  }
  return payload as T;
}

export type SearchFilters = ToolInput<"search_restaurants">;

function toQuery(filters: SearchFilters): string {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(filters)) {
    if (value === undefined || value === "") continue;
    for (const item of Array.isArray(value) ? value : [value]) params.append(key, String(item));
  }
  return params.toString();
}

export const api = {
  /** Every matching dish, so the page can show the versions of one dish together. */
  search: (filters: SearchFilters) =>
    request<ToolOutput<"search_restaurants">>(`/api/restaurants?dishes=all&${toQuery(filters)}`),
  menu: (restaurantId: string) =>
    request<ToolOutput<"get_menu">>(`/api/restaurants/${restaurantId}/menu`),
  cart: () => request<Cart>("/api/cart"),
  editCart: (edit: ToolInput<"add_to_cart">) =>
    request<ToolOutput<"add_to_cart">>("/api/cart/items", edit),
  preview: () => request<Quote>("/api/orders/preview", {}),
  place: (confirmationId: string) =>
    request<ToolOutput<"place_order">>("/api/orders", { confirmation_id: confirmationId }),
  orders: () => request<{ orders: Order[] }>("/api/orders"),
  order: (orderId: string) => request<Order>(`/api/orders/${orderId}`),
  cancelOrder: (orderId: string) => request<Order>(`/api/orders/${orderId}/cancel`, {}),
  group: () => request<HostGroup>("/api/group"),
  openGroup: () => request<GroupCode>("/api/group", {}),
  closeGroup: () => request<null>("/api/group", undefined, "DELETE"),
  removeFriend: (id: string) => request<null>(`/api/group/members/${id}`, undefined, "DELETE"),
  joinedGroup: (code: string) => request<JoinedGroup>(`/api/join/${code}`),
  join: (code: string, input: JoinInput) => request<JoinedGroup>(`/api/join/${code}`, input),
  pick: (code: string, input: PickInput) =>
    request<JoinedGroup>(`/api/join/${code}/picks`, input, "PUT"),
  tokens: () => request<{ tokens: TokenInfo[] }>("/api/tokens"),
  createToken: (label: string) =>
    request<{ id: string; token: string; expires_at: string }>("/api/tokens", { label }),
  revokeToken: (id: string) => request<null>(`/api/tokens/${id}`, undefined, "DELETE"),
  notes: () => request<{ notes: { id: string; note: string }[] }>("/api/notes"),
  forgetNote: (id: string) => request<null>(`/api/notes/${id}`, undefined, "DELETE"),
};

/** A personal token as the list shows it. The secret itself is only ever shown once. */
export interface TokenInfo {
  id: string;
  label: string | null;
  created_at: string;
  expires_at: string;
}
