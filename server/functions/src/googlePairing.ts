import {onRequest, Request} from "firebase-functions/v2/https";
import * as crypto from "crypto";
import {google} from "googleapis";
import {CodeChallengeMethod} from "google-auth-library";
import type {Response} from "express";
import {Timestamp} from "firebase-admin/firestore";
import {
  auth,
  authorizeDevice,
  db,
  getDeviceCode,
  getAuthorizationVersion,
  invalidatePendingAuthorizations,
  recordUserQuota,
  recordPairingAttempt,
  removeGoogleService,
  saveGoogleService,
  saveMealSheetTokens,
  savePhotosTokens,
} from "./utils/db";
import {authenticatedIdentity} from "./utils/requestAuth";
import type {RequestIdentity} from "./utils/requestAuth";
import {availableGoogleServices, coversService, googleServiceScopes, storedGoogleService, validGoogleService} from "./utils/googleServices";
import type {GoogleService} from "./utils/googleServices";
import {logSafeError} from "./utils/safeLog";
import {activityEnabled} from "./utils/features";
import {ACTIVITY_SCOPES, activityProfile, invitationHash, validInvitation} from "./utils/people";
import {readActivityInvitation, saveActivityConsent} from "./services/activitySharing";

const STATE_LIFETIME_MS = 10 * 60 * 1000;
const PHOTOS_SCOPE = "https://www.googleapis.com/auth/photospicker.mediaitems.readonly";
const MEALS_SCOPE = "https://www.googleapis.com/auth/spreadsheets.readonly";

interface OAuthState {
  userId: string;
  authorizationVersion: number;
  authTimeSeconds: number;
  kind: "photos" | "meals" | "activity" | "service";
  service?: GoogleService;
  inviteHash?: string;
  activityProfile?: {name: string; stepGoal: number; distanceGoal: number};
  codeVerifier: string;
  expiresAt: number;
  deleteAt?: Timestamp;
}

function requiredSetting(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is not configured`);
  return value;
}

function hash(value: string): string {
  return crypto.createHash("sha256").update(value).digest("hex");
}

function pairingRedirect(result: "expired" | "error" |
  "meals_connected" | "meals_denied" | "meals_error" |
  "activity_connected" | "activity_denied" | "activity_error" |
  "service_connected" | "service_denied" | "service_error", service?: GoogleService): string {
  const url = new URL(requiredSetting("PAIRING_URL"));
  if (result.startsWith("meals_")) url.pathname = "/meals";
  if (result.startsWith("activity_")) url.pathname = "/people";
  if (result.startsWith("service_")) url.pathname = "/calendars";
  if (service) url.searchParams.set("service", service);
  url.searchParams.set("result", result);
  return url.toString();
}

/** Start one Google permission screen, bound to this signed-in session and usable once within ten minutes. */
async function consentUrl(identity: RequestIdentity, scopes: readonly string[],
  details: Pick<OAuthState, "kind" | "service" | "activityProfile" | "inviteHash">): Promise<string> {
  const state = crypto.randomBytes(32).toString("base64url");
  const codeVerifier = crypto.randomBytes(48).toString("base64url");
  const record: OAuthState = {...details, userId: identity.userId, codeVerifier,
    authTimeSeconds: identity.authTimeSeconds || 0,
    authorizationVersion: await getAuthorizationVersion(identity.userId),
    expiresAt: Date.now() + STATE_LIFETIME_MS};
  await db.collection("oauth_states").doc(hash(state)).create({...record,
    deleteAt: Timestamp.fromMillis(record.expiresAt + 60 * 60 * 1000)});
  const client = new google.auth.OAuth2(requiredSetting("GOOGLE_CLIENT_ID"), undefined, requiredSetting("GOOGLE_REDIRECT_URI"));
  return client.generateAuthUrl({
    access_type: "offline", prompt: "consent", scope: ["openid", "email", ...scopes], state,
    code_challenge_method: CodeChallengeMethod.S256,
    code_challenge: crypto.createHash("sha256").update(codeVerifier).digest("base64url"),
  });
}

export async function consumeState(state: string): Promise<OAuthState | null> {
  const ref = db.collection("oauth_states").doc(hash(state));
  return db.runTransaction(async (transaction) => {
    const snapshot = await transaction.get(ref);
    if (!snapshot.exists) return null;
    transaction.delete(ref);
    const record = snapshot.data() as OAuthState;
    return Date.now() <= record.expiresAt ? record : null;
  });
}

export const beginGoogleLinkHandler = onRequest(
  {cors: true, maxInstances: 10, secrets: ["TOKEN_ENCRYPTION_KEY"]},
  handleBeginGoogleLink
);

/** A participant approves activity-only access from their own signed-in browser. */
export const beginGoogleActivityHandler = onRequest({cors: true, maxInstances: 5}, handleBeginGoogleActivity);
export async function handleBeginGoogleActivity(req: Request, res: Response): Promise<void> {
  res.set("Cache-Control", "private, no-store");
  if (req.method === "OPTIONS") {
    res.status(204).send(""); return;
  }
  if (req.method !== "POST") {
    res.status(405).json({error: "Method not allowed"}); return;
  }
  if (!activityEnabled()) {
    res.status(404).json({error: "Activity is not available."}); return;
  }
  const identity = await authenticatedIdentity(req);
  if (!identity) {
    res.status(401).json({error: "Sign in to connect your activity."}); return;
  }
  if (!identity.owner) {
    res.status(403).json({error: "Connect activity from your own Google account on a phone or computer."}); return;
  }
  const profile = activityProfile(req.body);
  if (!profile || req.body?.consent !== true || (req.body.invite !== undefined && !validInvitation(req.body.invite))) {
    res.status(400).json({error: "Enter your name and goals and approve activity sharing."}); return;
  }
  try {
    const inviteHash = req.body.invite ? invitationHash(req.body.invite) : undefined;
    if (inviteHash && (await readActivityInvitation(inviteHash)).dashboardId === identity.userId) {
      res.status(400).json({error: "Use the other person’s Google account for this invitation."}); return;
    }
    if (!await recordUserQuota(identity.userId, "activity_consent", 10, STATE_LIFETIME_MS)) {
      res.status(429).json({error: "Please wait before starting activity consent again."}); return;
    }
    res.status(200).json({authorizationUrl: await consentUrl(identity, ACTIVITY_SCOPES,
      {kind: "activity", activityProfile: profile, ...(inviteHash && {inviteHash})})});
  } catch (error) {
    logSafeError("Could not start activity consent", error);
    res.status(400).json({error: "Activity connection could not start. Check the invitation or try again."});
  }
}

/**
 * Link a TV to the person who is already signed in. No Google permission is involved: Calendar, Tasks
 * and the rest are each asked for when someone adds them.
 */
export async function handleBeginGoogleLink(req: Request, res: Response): Promise<void> {
  res.set("Cache-Control", "no-store");
  if (req.method === "OPTIONS") {
    res.status(204).send("");
    return;
  }
  if (req.method !== "POST") {
    res.status(405).json({error: "Method not allowed"});
    return;
  }
  try {
    const identity = await authenticatedIdentity(req);
    if (!identity) {
      res.status(401).json({error: "Valid Firebase ID token required"});
      return;
    }
    if (!identity.owner) {
      res.status(403).json({error: "Sign in with Google on the companion site to pair a TV"});
      return;
    }
    const userId = identity.userId;
    const code = req.body?.code;
    if (typeof code !== "string" || !/^[A-HJ-NP-Z2-9]{6}$/.test(code.toUpperCase())) {
      res.status(400).json({error: "Invalid TV code"});
      return;
    }
    if (!await recordPairingAttempt(userId)) {
      res.status(429).json({error: "Too many pairing attempts"});
      return;
    }
    const deviceCode = code.toUpperCase();
    const device = await getDeviceCode(deviceCode);
    if (!device || device.status !== "pending" || Date.now() > device.expiresAt) {
      res.status(410).json({error: "TV code expired or already used"});
      return;
    }

    const deviceId = crypto.randomBytes(16).toString("hex");
    const authorizationVersion = await getAuthorizationVersion(userId);
    const customToken = await auth.createCustomToken(userId, {dashboardDeviceId: deviceId});
    if (!await authorizeDevice(deviceCode, userId, customToken, deviceId, authorizationVersion, identity.authTimeSeconds || 0)) {
      res.status(410).json({error: "TV code expired or already used"});
      return;
    }
    res.status(200).json({connected: true});
  } catch (error) {
    logSafeError("Could not pair a TV", error);
    res.status(500).json({error: "Internal server error"});
  }
}

/** Photos and the meal Sheet ask for their own permission, from the companion site or a paired TV. */
function optionalConsent(kind: "photos" | "meals", scope: string, name: string) {
  return onRequest({cors: true, maxInstances: 10}, async (req, res) => {
    res.set("Cache-Control", "no-store");
    if (req.method === "OPTIONS") {
      res.status(204).send(""); return;
    }
    if (req.method !== "POST") {
      res.status(405).json({error: "Method not allowed"}); return;
    }
    const identity = await authenticatedIdentity(req);
    if (!identity) {
      res.status(401).json({error: "Valid Firebase ID token required"}); return;
    }
    try {
      if (!await recordUserQuota(identity.userId, `${kind}_consent`, 10, STATE_LIFETIME_MS)) {
        res.status(429).json({error: "Please wait before starting Google consent again"}); return;
      }
      res.status(200).json({authorizationUrl: await consentUrl(identity, [scope], {kind})});
    } catch (error) {
      logSafeError(`Could not start ${name} consent`, error);
      res.status(500).json({error: `Could not start ${name} connection`});
    }
  });
}
export const beginGooglePhotosHandler = optionalConsent("photos", PHOTOS_SCOPE, "Google Photos");
export const beginGoogleMealsHandler = optionalConsent("meals", MEALS_SCOPE, "meal Sheet");

/** The owner connects and disconnects Google Calendar and Tasks one at a time. */
export const googleServicesHandler = onRequest({cors: true, maxInstances: 5}, handleGoogleServices);
export async function handleGoogleServices(req: Request, res: Response): Promise<void> {
  res.set("Cache-Control", "private, no-store");
  if (req.method === "OPTIONS") {
    res.status(204).send(""); return;
  }
  if (req.method !== "GET" && req.method !== "POST") {
    res.status(405).json({error: "Method not allowed"}); return;
  }
  const identity = await authenticatedIdentity(req);
  if (!identity) {
    res.status(401).json({error: "Valid Firebase ID token required"}); return;
  }
  if (!identity.owner) {
    res.status(403).json({error: "Sign in with Google on the companion site to manage connections"}); return;
  }
  const {action, service} = req.body || {};
  if (req.method === "POST" && (!validGoogleService(service) || !["connect", "disconnect"].includes(action))) {
    res.status(400).json({error: "Choose a service to connect or disconnect."}); return;
  }
  try {
    if (action === "connect" && req.method === "POST") {
      if (!await recordUserQuota(identity.userId, "service_consent", 10, STATE_LIFETIME_MS)) {
        res.status(429).json({error: "Please wait before starting Google consent again"}); return;
      }
      res.status(200).json({authorizationUrl: await consentUrl(identity, googleServiceScopes(service), {kind: "service", service})});
      return;
    }
    if (req.method === "POST") {
      // A permission screen left open elsewhere must not reconnect it afterwards.
      await invalidatePendingAuthorizations(identity.userId);
      await removeGoogleService(identity.userId, service);
    }
    const user = (await db.collection("users").doc(identity.userId).get()).data();
    res.status(200).json({services: Object.fromEntries(availableGoogleServices().map((name) => [name, Boolean(storedGoogleService(user, name))]))});
  } catch (error) {
    logSafeError("Could not update a Google service", error);
    res.status(500).json({error: "Could not update this connection. Try again."});
  }
}

function photosResult(res: Response, message: string): void {
  const url = process.env.PAIRING_URL ? new URL("/dashboard", process.env.PAIRING_URL).toString() : "";
  const escaped = url.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");
  res.status(200).type("html").send(`<!doctype html><html lang="en"><meta name="viewport" content="width=device-width"><title>Google Photos · HomeScreen</title><body style="font:20px system-ui;padding:2rem;background:#0f172a;color:white"><h1>HomeScreen</h1><p>${message}</p><p>Return to the companion site or your TV to choose photos.</p>${escaped ? `<a style="color:#bcead8" href="${escaped}">Return to dashboard studio</a>` : ""}</body></html>`);
}

export const googleOAuthCallbackHandler = onRequest(
  {
    maxInstances: 10,
    secrets: ["GOOGLE_CLIENT_SECRET", "TOKEN_ENCRYPTION_KEY"],
  },
  async (req, res) => {
    res.set("Cache-Control", "no-store");
    res.set("Referrer-Policy", "no-referrer");
    res.set("X-Content-Type-Options", "nosniff");
    res.set("Content-Security-Policy", "default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'");
    let flow: OAuthState["kind"] | undefined;
    let service: GoogleService | undefined;
    if (req.method !== "GET") {
      res.status(405).send("Method not allowed");
      return;
    }
    const state = req.query.state;
    if (typeof state !== "string" || !/^[A-Za-z0-9_-]{40,64}$/.test(state)) {
      res.redirect(303, pairingRedirect("error"));
      return;
    }

    try {
      const record = await consumeState(state);
      if (!record) {
        res.redirect(303, pairingRedirect("expired"));
        return;
      }
      flow = record.kind;
      service = record.service;
      if (!Number.isSafeInteger(record.authTimeSeconds) || record.authTimeSeconds <= 0) {
        throw new Error("Start a new Google connection from a signed-in session");
      }
      if (req.query.error) {
        if (record.kind === "photos") photosResult(res, "Google Photos access was cancelled.");
        else if (record.kind === "activity") res.redirect(303, pairingRedirect("activity_denied"));
        else if (record.kind === "meals") res.redirect(303, pairingRedirect("meals_denied"));
        else res.redirect(303, pairingRedirect("service_denied", service));
        return;
      }
      const code = req.query.code;
      if (typeof code !== "string" || !code) {
        if (record.kind === "photos") photosResult(res, "Google Photos could not be connected.");
        else if (record.kind === "activity") res.redirect(303, pairingRedirect("activity_error"));
        else if (record.kind === "meals") res.redirect(303, pairingRedirect("meals_error"));
        else res.redirect(303, pairingRedirect("service_error", service));
        return;
      }

      const clientId = requiredSetting("GOOGLE_CLIENT_ID");
      const redirectUri = requiredSetting("GOOGLE_REDIRECT_URI");
      const oauthClient = new google.auth.OAuth2(
        clientId,
        requiredSetting("GOOGLE_CLIENT_SECRET"),
        redirectUri
      );
      const {tokens} = await oauthClient.getToken({code, codeVerifier: record.codeVerifier});
      if (!tokens.access_token || !tokens.refresh_token || !tokens.id_token) {
        throw new Error("Google did not return required tokens");
      }

      const ticket = await oauthClient.verifyIdToken({
        idToken: tokens.id_token,
        audience: clientId,
      });
      const googleSubject = ticket.getPayload()?.sub;
      const firebaseUser = await auth.getUser(record.userId);
      if (firebaseUser.disabled || !googleSubject || !firebaseUser.providerData.some(
        (provider) => provider.providerId === "google.com" && provider.uid === googleSubject
      )) {
        throw new Error("Google account did not match the signed-in Firebase user");
      }

      if (record.kind === "photos") {
        if (!tokens.scope?.split(" ").includes(PHOTOS_SCOPE)) {
          throw new Error("Google Photos permission was not granted");
        }
        await savePhotosTokens(record.userId, {
          accessToken: tokens.access_token,
          refreshToken: tokens.refresh_token,
          expiryDate: tokens.expiry_date ?? undefined,
          scope: tokens.scope,
        }, record.authorizationVersion, record.authTimeSeconds);
        photosResult(res, "Google Photos is connected.");
        return;
      }

      if (record.kind === "activity") {
        if (!activityEnabled()) throw new Error("Activity is not available.");
        if (!record.activityProfile) throw new Error("Activity profile is missing.");
        await saveActivityConsent(record.userId, {accessToken: tokens.access_token,
          refreshToken: tokens.refresh_token, expiryDate: tokens.expiry_date ?? undefined, scope: tokens.scope},
        record.authorizationVersion, record.authTimeSeconds, record.activityProfile, record.inviteHash);
        res.redirect(303, pairingRedirect("activity_connected")); return;
      }

      if (record.kind === "meals") {
        if (!tokens.scope?.split(" ").includes(MEALS_SCOPE)) {
          throw new Error("Google Sheets permission was not granted");
        }
        await saveMealSheetTokens(record.userId, {
          accessToken: tokens.access_token,
          refreshToken: tokens.refresh_token,
          expiryDate: tokens.expiry_date ?? undefined,
          scope: tokens.scope,
        }, record.authorizationVersion, record.authTimeSeconds);
        res.redirect(303, pairingRedirect("meals_connected"));
        return;
      }

      if (!service || !validGoogleService(service)) throw new Error("Unknown Google service");
      // Google lets people leave a box unticked; say so instead of showing an empty card later.
      if (!coversService(tokens.scope, service)) {
        res.redirect(303, pairingRedirect("service_denied", service)); return;
      }
      await saveGoogleService(record.userId, service, {
        accessToken: tokens.access_token,
        refreshToken: tokens.refresh_token,
        expiryDate: tokens.expiry_date ?? undefined,
        scope: tokens.scope,
      }, record.authorizationVersion, record.authTimeSeconds);
      res.redirect(303, pairingRedirect("service_connected", service));
    } catch (error) {
      logSafeError("Could not finish Google connection", error);
      if (flow === "photos") photosResult(res, "Google Photos could not be connected. Please try again.");
      else if (flow === "activity") res.redirect(303, pairingRedirect("activity_error"));
      else if (flow === "meals") res.redirect(303, pairingRedirect("meals_error"));
      else if (flow === "service") res.redirect(303, pairingRedirect("service_error", service));
      else res.redirect(303, pairingRedirect("error"));
    }
  }
);
