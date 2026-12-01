import type { NextFunction, Request, Response } from 'express';
import { adminAuth } from '../../lib/firebase-admin.ts';
import type { UserProfile } from '../../types/remoteDesk.ts';
import {
  getAuthTokenSecret,
  getUserByEmail,
  getUserByUid,
  syncAuthenticatedUserAndDevice,
} from '../db.ts';
import { verifySessionToken } from '../security.ts';

export const SESSION_COOKIE_NAME = 'vrd_session';

export interface VerifiedTokenUser {
  uid: string;
  email: string;
  displayName: string;
}

export interface AuthRequest extends Request {
  authUser?: VerifiedTokenUser;
  userProfile?: UserProfile;
}

export function parseCookieValue(
  cookieHeader: string | undefined,
  name: string
): string | null {
  if (!cookieHeader) return null;
  const pairs = cookieHeader.split(';');
  for (const part of pairs) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    if (key === name) {
      try {
        return decodeURIComponent(part.slice(idx + 1).trim());
      } catch {
        return part.slice(idx + 1).trim();
      }
    }
  }
  return null;
}

const IS_SERVERLESS = Boolean(
  process.env.VERCEL || process.env.AWS_LAMBDA_FUNCTION_NAME
);

export async function verifyBearerToken(
  token: string
): Promise<VerifiedTokenUser> {
  if (token.startsWith('vrd1.')) {
    const claims = verifySessionToken(token, getAuthTokenSecret());
    if (!claims) {
      throw new Error('Invalid or expired session token.');
    }
    const existing = getUserByUid(claims.uid) || getUserByEmail(claims.email);
    if (!existing) {
      if (IS_SERVERLESS) {
        return {
          uid: claims.uid,
          email: claims.email,
          displayName: claims.displayName,
        };
      }
      throw new Error('User account is inactive or missing.');
    }
    if (!existing.isActive) {
      throw new Error('User account is inactive or missing.');
    }
    return {
      uid: existing.uid,
      email: existing.email,
      displayName: existing.displayName,
    };
  }

  const decoded = await adminAuth.verifyIdToken(token);
  const email = decoded.email;
  if (!email || decoded.email_verified !== true) {
    throw new Error('Token missing verified email address.');
  }
  const displayName =
    decoded.name || email.split('@')[0].replace(/[._]/g, ' ');
  return {
    uid: decoded.uid,
    email: email.trim().toLowerCase(),
    displayName,
  };
}

export const requireAuth = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction
) => {
  const authHeader = req.headers.authorization;
  const bearerToken =
    authHeader && authHeader.startsWith('Bearer ')
      ? authHeader.slice('Bearer '.length).trim()
      : '';
  const cookieToken = parseCookieValue(req.headers.cookie, SESSION_COOKIE_NAME);
  const token = bearerToken || cookieToken || '';

  if (!token) {
    return res.status(401).json({ error: 'Authentication required.' });
  }

  try {
    req.authUser = await verifyBearerToken(token);
    next();
  } catch {
    return res.status(401).json({ error: 'Invalid or expired authentication token.' });
  }
};

export const requireProfile = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction
) => {
  if (!req.authUser) {
    return res.status(401).json({ error: 'Authentication required.' });
  }
  let profile =
    getUserByUid(req.authUser.uid) || getUserByEmail(req.authUser.email);
  if (!profile && IS_SERVERLESS) {
    try {
      profile = syncAuthenticatedUserAndDevice({
        uid: req.authUser.uid,
        email: req.authUser.email,
        displayName: req.authUser.displayName,
        userAgent: String(req.headers['user-agent'] || ''),
      }).user;
    } catch {
      profile = null;
    }
  }
  if (!profile) {
    return res.status(403).json({ error: 'User profile is not synced yet.' });
  }
  if (!profile.isActive) {
    return res.status(403).json({ error: 'Account has been deactivated by an administrator.' });
  }
  req.userProfile = profile;
  next();
};

export const requireAdmin = (
  req: AuthRequest,
  res: Response,
  next: NextFunction
) => {
  if (!req.userProfile || req.userProfile.roleSlug !== 'admin') {
    return res.status(403).json({ error: 'Administrator privileges required.' });
  }
  next();
};

