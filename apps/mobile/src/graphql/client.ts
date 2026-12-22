import { ApolloClient, HttpLink, InMemoryCache } from '@apollo/client';
import { setContext } from '@apollo/client/link/context';
import { mobileConfig } from '../config/env';
import { sessionAccessToken } from '../auth/session';

const httpLink = new HttpLink({
  uri: `${mobileConfig.apiUrl.replace(/\/+$/, '')}/graphql`,
});

const authLink = setContext(async (_, { headers }) => {
  const token = await sessionAccessToken();
  if (!token) throw new Error('Please sign in to continue.');
  return {
    headers: {
      ...headers,
      authorization: `Bearer ${token}`,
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
