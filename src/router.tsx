import { QueryClient } from "@tanstack/react-query";
import { createRouter } from "@tanstack/react-router";
import { routeTree } from "./routeTree.gen";
import { createIsomorphicFn } from "@tanstack/react-start";
import { getRequestHeader } from "@tanstack/react-start/server";

const getCspNonce = createIsomorphicFn()
  .server(() => getRequestHeader("x-staffinix-csp-nonce"))
  .client(
    () =>
      document.querySelector('meta[property="csp-nonce"]')?.getAttribute("content") ?? undefined,
  );

// Missing rows and denied access will not change on a retry, so show them at once.
const FINAL_ERROR = /not found|access denied|not authorized|authentication|forbidden|firewall/i;

export function shouldRetryQuery(failureCount: number, error: unknown): boolean {
  const message = error instanceof Error ? error.message : "";
  return failureCount < 3 && !FINAL_ERROR.test(message);
}

export const getRouter = () => {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: shouldRetryQuery } },
  });

  const router = createRouter({
    routeTree,
    ssr: { nonce: getCspNonce() },
    context: { queryClient },
    scrollRestoration: true,
    scrollToTopSelectors: ["[data-app-scroll]"],
    defaultPreloadStaleTime: 0,
    defaultPreload: "intent",
  });

  return router;
};
