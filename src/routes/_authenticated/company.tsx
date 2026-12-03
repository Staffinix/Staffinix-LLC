import { createFileRoute, redirect } from "@tanstack/react-router";

// The company team page lives at /users. Redirecting before render avoids a
// component-level redirect fighting the access guard's redirect to /forbidden.
export const Route = createFileRoute("/_authenticated/company")({
  beforeLoad: () => {
    throw redirect({ to: "/users", replace: true });
  },
});
