import type { PinDetailQuery } from '../graphql/generated/graphql';

export type AuthStackParamList = {
  Auth: undefined;
};

export type MapStackParamList = {
  Map: undefined;
  CreatorProfile: {
    userId: string;
    creator: NonNullable<PinDetailQuery['pin']>['creator'];
  };
  PinDetail: { pinId: string };
};

export type ProfileStackParamList = {
  Profile: { userId?: string } | undefined;
  EditProfile: undefined;
};

export type MyPinsStackParamList = {
  MyPins: undefined;
};

export type MainTabParamList = {
  MapTab: undefined;
  MyPinsTab: undefined;
  ProfileTab: undefined;
};
