import type { NavigatorScreenParams } from '@react-navigation/native';
import type { Coordinate } from '../location/mapLocation';
import type { PinDetailQuery } from '../graphql/generated/graphql';

export type AuthStackParamList = {
  Auth: undefined;
};

export interface CreatorFilter {
  id: string;
  username: string;
  center?: Coordinate;
}

export type MapStackParamList = {
  Map: { author?: CreatorFilter } | undefined;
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
  MapTab: NavigatorScreenParams<MapStackParamList> | undefined;
  MyPinsTab: undefined;
  ProfileTab: NavigatorScreenParams<ProfileStackParamList> | undefined;
};
