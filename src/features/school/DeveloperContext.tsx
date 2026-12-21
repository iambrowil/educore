import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { useSchool } from './SchoolContext';

interface DeveloperStatus {
  configured: boolean;
  claimed: boolean;
  unlocked: boolean;
  expiresAt: number | null;
}

interface DeveloperAuthResult {
  ok: boolean;
  error?: string;
}

interface DeveloperContextValue {
  /** Controls whether the hidden Developer Console modal/drawer is currently shown. */
  isOpen: boolean;
  /** True only when the server has verified the developer passcode and issued a live Bearer token. */
  isUnlocked: boolean;
  status: DeveloperStatus;
  loadingStatus: boolean;
  /** Discreetly opens the Developer Gate or Console (fetches latest status first). */
  openDeveloper: () => void;
  closeDeveloper: () => void;
  /** Hidden footer tap handler: 5 quick clicks within 2 seconds opens the Developer Gate. */
  registerHiddenClick: () => void;
  refreshStatus: () => Promise<void>;
  setupInitialPasscode: (passcode: string) => Promise<DeveloperAuthResult>;
  unlockWithPasscode: (passcode: string) => Promise<DeveloperAuthResult>;
  lockDeveloper: () => Promise<void>;
}

const DEFAULT_STATUS: DeveloperStatus = {
  configured: false,
  claimed: false,
  unlocked: false,
  expiresAt: null,
};

const DeveloperContext = createContext<DeveloperContextValue | null>(null);

export function DeveloperProvider({ children }: { children: ReactNode }) {
  const { setDeveloperAuthorized, currentUser } = useSchool();

  // Bearer token is stored strictly in React memory — never localStorage or sessionStorage.
  const [token, setToken] = useState<string | null>(null);
  const [isOpen, setIsOpen] = useState(false);
  const [status, setStatus] = useState<DeveloperStatus>(DEFAULT_STATUS);
  const [loadingStatus, setLoadingStatus] = useState(false);

  const clickTimestampsRef = useRef<number[]>([]);
  const prevUserIdRef = useRef<string | null>(currentUser?.id ?? null);

  const applySession = useCallback(
    (nextToken: string | null, expiresAt: number | null) => {
      setToken(nextToken);
      const unlocked = Boolean(nextToken);
      setDeveloperAuthorized(unlocked);
      setStatus((prev) => ({
        ...prev,
        claimed: unlocked ? true : prev.claimed,
        unlocked,
        expiresAt: unlocked ? expiresAt : null,
      }));
    },
    [setDeveloperAuthorized],
  );

  const refreshStatus = useCallback(
    async (overrideToken?: string | null) => {
      setLoadingStatus(true);
      try {
        const activeToken = overrideToken !== undefined ? overrideToken : token;
        const headers: Record<string, string> = { 'X-Requested-With': 'EduCore' };
        if (activeToken) {
          headers.Authorization = `Bearer ${activeToken}`;
        }
        const res = await fetch('/api/developer/status', { headers });
        if (!res.ok) return;
        const data = (await res.json()) as Partial<DeveloperStatus>;
        const nextUnlocked = Boolean(data.unlocked && activeToken);
        setStatus({
          configured: Boolean(data.configured),
          claimed: Boolean(data.claimed),
          unlocked: nextUnlocked,
          expiresAt: nextUnlocked ? data.expiresAt ?? null : null,
        });
        if (!nextUnlocked && activeToken) {
          setToken(null);
          setDeveloperAuthorized(false);
        }
      } catch {
        // Keep current locked state if API is momentarily unreachable.
      } finally {
        setLoadingStatus(false);
      }
    },
    [token, setDeveloperAuthorized],
  );

  const openDeveloper = useCallback(() => {
    setIsOpen(true);
    void refreshStatus();
  }, [refreshStatus]);

  const closeDeveloper = useCallback(() => {
    setIsOpen(false);
  }, []);

  const registerHiddenClick = useCallback(() => {
    const now = Date.now();
    const recent = clickTimestampsRef.current.filter((t) => now - t <= 2200);
    recent.push(now);
    if (recent.length >= 5) {
      clickTimestampsRef.current = [];
      openDeveloper();
    } else {
      clickTimestampsRef.current = recent;
    }
  }, [openDeveloper]);

  const setupInitialPasscode = useCallback(
    async (passcode: string): Promise<DeveloperAuthResult> => {
      try {
        const res = await fetch('/api/developer/setup', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-Requested-With': 'EduCore',
          },
          body: JSON.stringify({ passcode }),
        });
        const data = (await res.json().catch(() => ({}))) as {
          token?: string;
          expiresAt?: number;
          error?: string;
        };
        if (!res.ok || !data.token) {
          return { ok: false, error: data.error ?? 'Could not save developer passcode.' };
        }
        applySession(data.token, data.expiresAt ?? null);
        return { ok: true };
      } catch {
        return { ok: false, error: 'Unable to reach the developer verification server.' };
      }
    },
    [applySession],
  );

  const unlockWithPasscode = useCallback(
    async (passcode: string): Promise<DeveloperAuthResult> => {
      try {
        const res = await fetch('/api/developer/unlock', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-Requested-With': 'EduCore',
          },
          body: JSON.stringify({ passcode }),
        });
        const data = (await res.json().catch(() => ({}))) as {
          token?: string;
          expiresAt?: number;
          error?: string;
        };
        if (!res.ok || !data.token) {
          return { ok: false, error: data.error ?? 'Incorrect developer passcode.' };
        }
        applySession(data.token, data.expiresAt ?? null);
        return { ok: true };
      } catch {
        return { ok: false, error: 'Unable to reach the developer verification server.' };
      }
    },
    [applySession],
  );

  const lockDeveloper = useCallback(async () => {
    const activeToken = token;
    applySession(null, null);
    setIsOpen(false);
    if (!activeToken) return;
    try {
      await fetch('/api/developer/lock', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${activeToken}`,
          'X-Requested-With': 'EduCore',
        },
      });
    } catch {
      // Session is already cleared from client memory.
    }
  }, [token, applySession]);

  // Global hidden keyboard shortcut: Ctrl+Shift+Alt+D (or Cmd+Shift+Alt+D on macOS).
  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (
        (event.ctrlKey || event.metaKey) &&
        event.shiftKey &&
        event.altKey &&
        event.key.toLowerCase() === 'd'
      ) {
        event.preventDefault();
        openDeveloper();
      }
    }
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [openDeveloper]);

  // Automatically lock Developer Mode if the signed-in user signs out.
  useEffect(() => {
    const prevId = prevUserIdRef.current;
    const nextId = currentUser?.id ?? null;
    prevUserIdRef.current = nextId;
    if (prevId && !nextId && token) {
      void lockDeveloper();
    }
  }, [currentUser?.id, token, lockDeveloper]);

  const value = useMemo<DeveloperContextValue>(
    () => ({
      isOpen,
      isUnlocked: Boolean(token && status.unlocked),
      status,
      loadingStatus,
      openDeveloper,
      closeDeveloper,
      registerHiddenClick,
      refreshStatus,
      setupInitialPasscode,
      unlockWithPasscode,
      lockDeveloper,
    }),
    [
      isOpen,
      token,
      status,
      loadingStatus,
      openDeveloper,
      closeDeveloper,
      registerHiddenClick,
      refreshStatus,
      setupInitialPasscode,
      unlockWithPasscode,
      lockDeveloper,
    ],
  );

  return <DeveloperContext.Provider value={value}>{children}</DeveloperContext.Provider>;
}

export function useDeveloper(): DeveloperContextValue {
  const ctx = useContext(DeveloperContext);
  if (!ctx) throw new Error('useDeveloper must be used inside DeveloperProvider.');
  return ctx;
}
