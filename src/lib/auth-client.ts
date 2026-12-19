import { passkeyClient } from "@better-auth/passkey/client";
import { adminClient, twoFactorClient, usernameClient } from "better-auth/client/plugins";
import { createAuthClient } from "better-auth/react";

export const authClient = createAuthClient({
  plugins: [
    usernameClient(),
    adminClient(),
    twoFactorClient({
      onTwoFactorRedirect() {
        const next = new URLSearchParams(window.location.search).get("next");
        // eslint-disable-next-line @next/next/no-location-assign-relative-destination -- runs outside React, so no router
        window.location.href = "/login/two-factor" + (next ? `?next=${encodeURIComponent(next)}` : "");
      },
    }),
    passkeyClient(),
  ],
});
