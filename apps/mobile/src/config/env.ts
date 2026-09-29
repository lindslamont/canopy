export const mobileConfig = {
  apiUrl: process.env.MOBILE_API_URL ?? 'http://localhost:4000',
  oidcIssuerUrl:
    process.env.MOBILE_OIDC_ISSUER_URL ??
    'http://localhost:8080/realms/geo-content',
  oidcClientId: process.env.MOBILE_OIDC_CLIENT_ID ?? 'geo-content-mobile',
};
