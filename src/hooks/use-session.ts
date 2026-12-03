import type { User } from "@supabase/supabase-js";
import {
  createContext,
  createElement,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from "react";

import { supabase } from "@/integrations/supabase/client";

let signingOut = false;
const signOutListeners = new Set<(value: boolean) => void>();

function setSigningOut(value: boolean) {
  signingOut = value;
  signOutListeners.forEach((listener) => listener(value));
}

export function beginSignOut() {
  setSigningOut(true);
}

export function cancelSignOut() {
  setSigningOut(false);
}

function useVerifiedSession() {
  const [user, setUser] = useState<User | null>(null);
  const [ready, setReady] = useState(false);
  const [isSigningOut, setIsSigningOut] = useState(signingOut);

  useEffect(() => {
    let active = true;
    let revision = 0;
    let verified = false;

    const synchronizeUser = async () => {
      const currentRevision = ++revision;
      const {
        data: { user: verifiedUser },
        error,
      } = await supabase.auth.getUser();

      if (!active || currentRevision !== revision) return;
      verified = true;
      setUser(error ? null : verifiedUser);
      setReady(true);
      if (!error && verifiedUser) setSigningOut(false);
    };

    signOutListeners.add(setIsSigningOut);
    // Show the app from the session stored in this browser at once, instead of
    // waiting a round trip to Supabase Auth. getUser below still confirms it and
    // signs the user out if it was revoked; every server request is verified too.
    void supabase.auth.getSession().then(({ data: { session } }) => {
      if (!active || verified || !session?.user) return;
      setUser(session.user);
      setReady(true);
    });
    void synchronizeUser();

    const { data } = supabase.auth.onAuthStateChange((event) => {
      if (event === "SIGNED_OUT") {
        revision++;
        setUser(null);
        setReady(true);
        setSigningOut(false);
        return;
      }

      // INITIAL_SESSION is covered by the call above, so it is not verified twice.
      if (event === "SIGNED_IN" || event === "TOKEN_REFRESHED" || event === "USER_UPDATED") {
        queueMicrotask(() => void synchronizeUser());
      }
    });

    return () => {
      active = false;
      signOutListeners.delete(setIsSigningOut);
      data.subscription.unsubscribe();
    };
  }, []);

  return {
    user,
    ready,
    isSigningOut,
    isAuthenticated: ready && Boolean(user) && !isSigningOut,
  };
}

const SessionContext = createContext<ReturnType<typeof useVerifiedSession> | null>(null);

export function SessionProvider({ children }: { children: ReactNode }) {
  const session = useVerifiedSession();
  return createElement(SessionContext.Provider, { value: session }, children);
}

export function useSession() {
  const session = useContext(SessionContext);
  if (!session) throw new Error("useSession requires SessionProvider");
  return session;
}
