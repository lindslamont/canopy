export type AuthStackParamList = {
  Auth: undefined;
};

export type MapStackParamList = {
  Map: undefined;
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
