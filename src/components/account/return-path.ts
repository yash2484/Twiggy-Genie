const GROUP_LINK = /^\/join\/[\w-]{22}$/;

/**
 * Where to go after signing in or saving food rules. Only a group link can ask to be returned to,
 * so a crafted `next` cannot send anyone to another site.
 */
export function returnPath(next: string | string[] | undefined): string {
  return typeof next === "string" && GROUP_LINK.test(next) ? next : "/";
}

/** Keeps the way back while moving between the account pages. */
export function withReturn(page: string, returnTo: string): string {
  return returnTo === "/" ? page : `${page}?next=${encodeURIComponent(returnTo)}`;
}
