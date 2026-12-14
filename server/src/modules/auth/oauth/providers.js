const { createRemoteJWKSet, jwtVerify } = require('jose');
const env = require('../../../config/env');

// Both providers return { providerId, name, email, avatarUrl }. The email is
// only filled in when the provider has verified it.

async function requestJson(url, options) {
  const response = await fetch(url, { ...options, signal: AbortSignal.timeout(10_000) });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) {
    const reason = body.error_description ?? body.error ?? body.title ?? 'no details';
    throw new Error(`${new URL(url).host} answered ${response.status}: ${reason}`);
  }
  return body;
}

const form = (fields) => ({
  method: 'POST',
  headers: { 'content-type': 'application/x-www-form-urlencoded' },
  body: new URLSearchParams(fields),
});

let googleConfig;
async function getGoogleConfig() {
  googleConfig ??= await requestJson(`${env.GOOGLE_ISSUER}/.well-known/openid-configuration`);
  googleConfig.keys ??= createRemoteJWKSet(new URL(googleConfig.jwks_uri));
  return googleConfig;
}

const google = {
  clientId: env.GOOGLE_CLIENT_ID,
  clientSecret: env.GOOGLE_CLIENT_SECRET,

  async authorizeUrl({ state, nonce, codeChallenge, redirectUri }) {
    const { authorization_endpoint: endpoint } = await getGoogleConfig();
    return `${endpoint}?${new URLSearchParams({
      client_id: this.clientId,
      redirect_uri: redirectUri,
      response_type: 'code',
      scope: 'openid email profile',
      state,
      nonce,
      code_challenge: codeChallenge,
      code_challenge_method: 'S256',
      prompt: 'select_account',
    })}`;
  },

  async fetchProfile({ code, codeVerifier, nonce, redirectUri }) {
    const config = await getGoogleConfig();
    const tokens = await requestJson(
      config.token_endpoint,
      form({
        grant_type: 'authorization_code',
        code,
        code_verifier: codeVerifier,
        redirect_uri: redirectUri,
        client_id: this.clientId,
        client_secret: this.clientSecret,
      }),
    );
    const { payload } = await jwtVerify(tokens.id_token, config.keys, {
      issuer: config.issuer,
      audience: this.clientId,
    });
    if (payload.nonce !== nonce) throw new Error('Google sent an id token for another login');
    return {
      providerId: payload.sub,
      name: payload.name,
      email: payload.email_verified === true ? payload.email : undefined,
      avatarUrl: payload.picture,
    };
  },
};

const x = {
  clientId: env.X_CLIENT_ID,
  clientSecret: env.X_CLIENT_SECRET,

  async authorizeUrl({ state, codeChallenge, redirectUri }) {
    return `${env.X_AUTHORIZE_URL}?${new URLSearchParams({
      client_id: this.clientId,
      redirect_uri: redirectUri,
      response_type: 'code',
      scope: 'users.read tweet.read users.email',
      state,
      code_challenge: codeChallenge,
      code_challenge_method: 'S256',
    })}`;
  },

  async fetchProfile({ code, codeVerifier, redirectUri }) {
    const request = form({
      grant_type: 'authorization_code',
      code,
      code_verifier: codeVerifier,
      redirect_uri: redirectUri,
    });
    request.headers.authorization = `Basic ${Buffer.from(`${this.clientId}:${this.clientSecret}`).toString('base64')}`;
    const tokens = await requestJson(`${env.X_API_URL}/2/oauth2/token`, request);
    const { data } = await requestJson(
      `${env.X_API_URL}/2/users/me?user.fields=profile_image_url,confirmed_email`,
      { headers: { authorization: `Bearer ${tokens.access_token}` } },
    );
    return {
      providerId: data.id,
      name: data.name,
      email: data.confirmed_email,
      avatarUrl: data.profile_image_url,
    };
  },
};

const all = { google, x };
const enabled = Object.fromEntries(
  Object.entries(all).filter(([, provider]) => provider.clientId && provider.clientSecret),
);

module.exports = enabled;
