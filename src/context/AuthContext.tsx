import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from 'react';
import {
  GoogleAuthProvider,
  User as FirebaseUser,
  onAuthStateChanged,
  signInWithPopup,
  signOut as firebaseSignOut,
} from 'firebase/auth';
import { io, Socket } from 'socket.io-client';
import {
  auth,
  gmailAuthProvider,
  googleAuthProvider,
} from '../lib/firebase';
import {
  fetchCurrentSessionApi,
  getApiBaseUrl,
  getApiUrl,
  loginWithPasswordApi,
  notifyLogout,
  registerWithPasswordApi,
  syncAuthenticatedProfile,
} from '../lib/remoteDeskApi';
import {
  DeviceRecord,
  IceServerConfig,
  UserProfile,
} from '../types/remoteDesk';

export type ConnectionReadyState =
  | 'ready'
  | 'connecting'
  | 'disconnected'
  | 'unauthenticated';

interface AuthContextValue {
  firebaseUser: FirebaseUser | null;
  profile: UserProfile | null;
  device: DeviceRecord | null;
  iceServers: IceServerConfig[];
  socket: Socket | null;
  connectionState: ConnectionReadyState;
  loading: boolean;
  authError: string | null;
  gmailAccessToken: string | null;
  signInWithGoogle: () => Promise<UserProfile | null>;
  signInWithPassword: (params: {
    email: string;
    password: string;
  }) => Promise<UserProfile | null>;
  registerWithPassword: (params: {
    email: string;
    password: string;
    displayName: string;
    department?: string;
  }) => Promise<UserProfile | null>;
  connectGmail: () => Promise<string | null>;
  clearGmailToken: () => void;
  signOut: () => Promise<void>;
  apiFetch: <T = unknown>(url: string, init?: RequestInit) => Promise<T>;
  getAuthToken: () => Promise<string | null>;
  refreshProfile: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

function formatFirebaseAuthError(err: unknown, fallback: string): string {
  const raw = err instanceof Error ? err.message : fallback;
  const code =
    typeof err === 'object' && err !== null && 'code' in err
      ? String((err as { code?: unknown }).code || '')
      : '';
  const combined = `${code} ${raw}`;

  if (combined.includes('auth/unauthorized-domain')) {
    const host =
      typeof window !== 'undefined' ? window.location.hostname : '';
    return `Domain "${host}" is not authorized for Google Sign-In. You can sign in immediately using Email & Password above, or add "${host}" under Firebase Authentication -> Settings -> Authorized domains.`;
  }
  if (combined.includes('auth/popup-blocked')) {
    return 'Google Sign-In popup was blocked by your browser. Allow popups for this site or sign in with Email & Password.';
  }
  if (combined.includes('auth/popup-closed-by-user')) {
    return 'Google Sign-In popup was closed before completing. Try again or sign in with Email & Password.';
  }
  if (combined.includes('auth/operation-not-allowed')) {
    return 'Google Sign-In is not yet enabled in Firebase Console. Use Email & Password sign-in or enable the Google provider in Firebase Authentication.';
  }
  return raw || fallback;
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [firebaseUser, setFirebaseUser] = useState<FirebaseUser | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [device, setDevice] = useState<DeviceRecord | null>(null);
  const [iceServers, setIceServers] = useState<IceServerConfig[]>([
    { urls: 'stun:stun.l.google.com:19302' },
  ]);
  const [socket, setSocket] = useState<Socket | null>(null);
  const [connectionState, setConnectionState] =
    useState<ConnectionReadyState>('connecting');
  const [loading, setLoading] = useState(true);
  const [authError, setAuthError] = useState<string | null>(null);
  const [gmailAccessToken, setGmailAccessToken] = useState<string | null>(null);

  // Tokens held strictly in JS memory — never written to localStorage/sessionStorage
  const tokenRef = useRef<string | null>(null);
  const gmailTokenRef = useRef<string | null>(null);
  const socketRef = useRef<Socket | null>(null);

  const getFreshToken = useCallback(
    async (forceRefresh = false): Promise<string | null> => {
      const current = auth.currentUser;
      if (current) {
        const token = await current.getIdToken(forceRefresh);
        tokenRef.current = token;
        return token;
      }
      return tokenRef.current;
    },
    []
  );

  const apiFetch = useCallback(
    async <T = unknown>(url: string, init: RequestInit = {}): Promise<T> => {
      let token = tokenRef.current || (await getFreshToken(false));
      const headers = new Headers(init.headers || {});
      if (token) {
        headers.set('Authorization', `Bearer ${token}`);
      }
      if (!(init.body instanceof FormData) && !headers.has('Content-Type')) {
        headers.set('Content-Type', 'application/json');
      }

      const targetUrl = getApiUrl(url);
      let res = await fetch(targetUrl, {
        ...init,
        headers,
        credentials: 'include',
      });

      if (res.status === 401 && auth.currentUser) {
        token = await getFreshToken(true);
        if (token) {
          headers.set('Authorization', `Bearer ${token}`);
          res = await fetch(targetUrl, {
            ...init,
            headers,
            credentials: 'include',
          });
        }
      }

      const contentType = res.headers.get('content-type') || '';
      const payload = contentType.includes('application/json')
        ? await res.json()
        : null;

      if (!res.ok) {
        if (res.status === 404 && !payload?.error) {
          throw new Error(
            'Backend API (/api) returned 404 on this host. Open the full-stack Cloud Run / AI Studio app URL, or set VITE_API_BASE_URL when deploying the frontend separately (e.g., on Vercel or Firebase Hosting).'
          );
        }
        throw new Error(
          payload?.error || `Request failed with status ${res.status}`
        );
      }
      return payload as T;
    },
    [getFreshToken]
  );

  const disconnectSocket = useCallback(() => {
    if (socketRef.current) {
      socketRef.current.disconnect();
      socketRef.current = null;
    }
    setSocket(null);
  }, []);

  const connectSocket = useCallback(
    async (token: string | null) => {
      if (socketRef.current) {
        socketRef.current.disconnect();
        socketRef.current = null;
      }

      setConnectionState('connecting');
      const socketOptions = {
        auth: token ? { token } : {},
        withCredentials: true,
        transports: ['websocket', 'polling'],
        reconnection: true,
        reconnectionAttempts: Infinity,
        reconnectionDelay: 1500,
      };
      const baseApiUrl = getApiBaseUrl();
      const nextSocket = baseApiUrl
        ? io(baseApiUrl, socketOptions)
        : io(socketOptions);

      let consecutiveConnectErrors = 0;
      nextSocket.on('connect', () => {
        consecutiveConnectErrors = 0;
        setConnectionState('ready');
      });

      nextSocket.on('disconnect', () => {
        setConnectionState('disconnected');
      });

      nextSocket.on('connect_error', async (err) => {
        consecutiveConnectErrors += 1;
        setConnectionState('disconnected');
        const msg = err instanceof Error ? err.message : '';
        if (
          consecutiveConnectErrors >= 3 &&
          !baseApiUrl &&
          (msg.includes('404') || msg.includes('xhr poll error'))
        ) {
          nextSocket.io.opts.reconnection = false;
          nextSocket.disconnect();
          return;
        }
        const refreshed = await getFreshToken(true).catch(() => null);
        if (refreshed) {
          nextSocket.auth = { token: refreshed };
        }
      });

      socketRef.current = nextSocket;
      setSocket(nextSocket);
    },
    [getFreshToken]
  );

  const finalizeAuthenticatedState = useCallback(
    async (
      userProfile: UserProfile,
      deviceRecord: DeviceRecord,
      token: string | null
    ) => {
      setProfile(userProfile);
      setDevice(deviceRecord);
      const iceRes = await apiFetch<{ iceServers: IceServerConfig[] }>(
        '/api/ice-servers'
      ).catch(() => ({
        iceServers: [{ urls: 'stun:stun.l.google.com:19302' }],
      }));
      if (iceRes.iceServers?.length) {
        setIceServers(iceRes.iceServers);
      }
      await connectSocket(token);
      return userProfile;
    },
    [apiFetch, connectSocket]
  );

  const syncUserSession = useCallback(
    async (user: FirebaseUser) => {
      try {
        setAuthError(null);
        const token = await user.getIdToken();
        tokenRef.current = token;
        const { user: userProfile, device: deviceRecord } =
          await syncAuthenticatedProfile(apiFetch);
        return await finalizeAuthenticatedState(userProfile, deviceRecord, token);
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : 'Unable to authenticate session.';
        setAuthError(msg);
        setConnectionState('unauthenticated');
        return null;
      }
    },
    [apiFetch, finalizeAuthenticatedState]
  );

  const restoreCookieSession = useCallback(async () => {
    try {
      const { user: userProfile, device: deviceRecord } =
        await fetchCurrentSessionApi(apiFetch);
      await finalizeAuthenticatedState(
        userProfile,
        deviceRecord,
        tokenRef.current
      );
      return true;
    } catch {
      return false;
    }
  }, [apiFetch, finalizeAuthenticatedState]);

  const refreshProfile = useCallback(async () => {
    if (auth.currentUser) {
      const { user, device: dev } = await syncAuthenticatedProfile(apiFetch);
      setProfile(user);
      setDevice(dev);
      return;
    }
    const { user, device: dev } = await fetchCurrentSessionApi(apiFetch);
    setProfile(user);
    setDevice(dev);
  }, [apiFetch]);

  useEffect(() => {
    let active = true;
    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      if (!active) return;
      setFirebaseUser(user);
      if (user) {
        await syncUserSession(user);
      } else {
        const restored = await restoreCookieSession();
        if (!active) return;
        if (!restored) {
          tokenRef.current = null;
          gmailTokenRef.current = null;
          setGmailAccessToken(null);
          setProfile(null);
          setDevice(null);
          disconnectSocket();
          setConnectionState('unauthenticated');
        }
      }
      if (active) setLoading(false);
    });

    return () => {
      active = false;
      unsubscribe();
      disconnectSocket();
    };
  }, [disconnectSocket, restoreCookieSession, syncUserSession]);

  const clearGmailToken = useCallback(() => {
    gmailTokenRef.current = null;
    setGmailAccessToken(null);
  }, []);

  const signInWithPassword = useCallback(
    async (params: {
      email: string;
      password: string;
    }): Promise<UserProfile | null> => {
      setAuthError(null);
      try {
        const { user, device: deviceRecord, token } =
          await loginWithPasswordApi(apiFetch, params);
        tokenRef.current = token;
        return await finalizeAuthenticatedState(user, deviceRecord, token);
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : 'Unable to sign in.';
        setAuthError(msg);
        throw new Error(msg);
      }
    },
    [apiFetch, finalizeAuthenticatedState]
  );

  const registerWithPassword = useCallback(
    async (params: {
      email: string;
      password: string;
      displayName: string;
      department?: string;
    }): Promise<UserProfile | null> => {
      setAuthError(null);
      try {
        const { user, device: deviceRecord, token } =
          await registerWithPasswordApi(apiFetch, params);
        tokenRef.current = token;
        return await finalizeAuthenticatedState(user, deviceRecord, token);
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : 'Unable to create account.';
        setAuthError(msg);
        throw new Error(msg);
      }
    },
    [apiFetch, finalizeAuthenticatedState]
  );

  const signInWithGoogle = useCallback(async (): Promise<UserProfile | null> => {
    setAuthError(null);
    try {
      const cred = await signInWithPopup(auth, googleAuthProvider);
      return syncUserSession(cred.user);
    } catch (err) {
      const friendly = formatFirebaseAuthError(
        err,
        'Unable to sign in with Google.'
      );
      setAuthError(friendly);
      throw new Error(friendly);
    }
  }, [syncUserSession]);

  const connectGmail = useCallback(async (): Promise<string | null> => {
    setAuthError(null);
    try {
      const cred = await signInWithPopup(auth, gmailAuthProvider);
      const oauthCred = GoogleAuthProvider.credentialFromResult(cred);
      if (!oauthCred?.accessToken) {
        throw new Error('Google did not return a Gmail access token.');
      }
      gmailTokenRef.current = oauthCred.accessToken;
      setGmailAccessToken(oauthCred.accessToken);
      if (!profile) {
        await syncUserSession(cred.user);
      }
      return oauthCred.accessToken;
    } catch (err) {
      const friendly = formatFirebaseAuthError(
        err,
        'Unable to authorize Gmail access.'
      );
      setAuthError(friendly);
      throw new Error(friendly);
    }
  }, [profile, syncUserSession]);

  const signOut = useCallback(async () => {
    try {
      await notifyLogout(apiFetch);
    } finally {
      tokenRef.current = null;
      gmailTokenRef.current = null;
      setGmailAccessToken(null);
      disconnectSocket();
      setProfile(null);
      setDevice(null);
      setConnectionState('unauthenticated');
      if (auth.currentUser) {
        await firebaseSignOut(auth).catch(() => {});
      }
    }
  }, [apiFetch, disconnectSocket]);

  const getAuthToken = useCallback(async () => {
    return getFreshToken(false);
  }, [getFreshToken]);

  return (
    <AuthContext.Provider
      value={{
        firebaseUser,
        profile,
        device,
        iceServers,
        socket,
        connectionState,
        loading,
        authError,
        gmailAccessToken,
        signInWithGoogle,
        signInWithPassword,
        registerWithPassword,
        connectGmail,
        clearGmailToken,
        signOut,
        apiFetch,
        getAuthToken,
        refreshProfile,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside AuthProvider');
  }
  return ctx;
}
