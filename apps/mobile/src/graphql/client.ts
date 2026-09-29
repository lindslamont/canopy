import { ApolloClient, HttpLink, InMemoryCache } from '@apollo/client';
import { setContext } from '@apollo/client/link/context';
import { mobileConfig } from '../config/env';
import { getStoredAccessToken } from '../auth/tokenStorage';

const httpLink = new HttpLink({
  uri: `${mobileConfig.apiUrl.replace(/\/+$/, '')}/graphql`,
});

const authLink = setContext(async (_, { headers }) => {
  const token = await getStoredAccessToken();
  return {
    headers: {
      ...headers,
      ...(token ? { authorization: `Bearer ${token}` } : {}),
    },
  };
});

export const apolloClient = new ApolloClient({
  link: authLink.concat(httpLink),
  cache: new InMemoryCache({
    typePolicies: {
      UserProfile: { keyFields: ['id'] },
      ContentCategory: { keyFields: ['id'] },
      Pin: { keyFields: ['id'] },
      MapPin: { keyFields: ['id'] },
      MediaAsset: { keyFields: ['id'] },
    },
  }),
});
