import React, { useState } from 'react';
import { LandingScreen } from '../screens/LandingScreen';
import { colors, type } from '../theme';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { createStackNavigator } from '@react-navigation/stack';
import { AuthScreen } from '../screens/AuthScreen';
import { EditProfileScreen } from '../screens/EditProfileScreen';
import { MapScreen } from '../screens/MapScreen';
import { MyPinsScreen } from '../screens/MyPinsScreen';
import { PinDetailScreen } from '../screens/PinDetailScreen';
import { CreatorProfileScreen, ProfileScreen } from '../screens/ProfileScreen';
import { useAuth } from '../auth/AuthContext';
import type {
  AuthStackParamList,
  MainTabParamList,
  MapStackParamList,
  MyPinsStackParamList,
  ProfileStackParamList,
} from './types';

const AuthStack = createStackNavigator<AuthStackParamList>();
const MapStack = createStackNavigator<MapStackParamList>();
const MyPinsStack = createStackNavigator<MyPinsStackParamList>();
const ProfileStack = createStackNavigator<ProfileStackParamList>();
const MainTabs = createBottomTabNavigator<MainTabParamList>();

const header = {
  headerTitleStyle: { ...type.title, fontSize: 22 },
  headerTintColor: colors.green,
  headerShadowVisible: false,
  headerStyle: { backgroundColor: colors.cream },
};

function AuthNavigator() {
  return (
    <AuthStack.Navigator>
      <AuthStack.Screen
        name="Auth"
        component={AuthScreen}
        options={{ headerShown: false }}
      />
    </AuthStack.Navigator>
  );
}

function MapNavigator() {
  return (
    <MapStack.Navigator screenOptions={header}>
      <MapStack.Screen name="Map" component={MapScreen} />
      <MapStack.Screen
        name="PinDetail"
        component={PinDetailScreen}
        options={{ title: 'Pin' }}
      />
      <MapStack.Screen
        name="CreatorProfile"
        component={CreatorProfileScreen}
        options={{ title: 'Profile' }}
      />
    </MapStack.Navigator>
  );
}

function MyPinsNavigator() {
  return (
    <MyPinsStack.Navigator screenOptions={header}>
      <MyPinsStack.Screen
        name="MyPins"
        component={MyPinsScreen}
        options={{ title: 'My Pins' }}
      />
    </MyPinsStack.Navigator>
  );
}

function ProfileNavigator() {
  return (
    <ProfileStack.Navigator screenOptions={header}>
      <ProfileStack.Screen name="Profile" component={ProfileScreen} />
      <ProfileStack.Screen
        name="EditProfile"
        component={EditProfileScreen}
        options={{ title: 'Edit Profile' }}
      />
    </ProfileStack.Navigator>
  );
}

function MainNavigator() {
  return (
    <MainTabs.Navigator
      initialRouteName="MapTab"
      screenOptions={{
        headerShown: false,
        tabBarIconStyle: { display: 'none' },
        tabBarItemStyle: { justifyContent: 'center' },
        tabBarLabelStyle: {
          fontWeight: '300',
          letterSpacing: 0.4,
          fontSize: 16,
        },
        tabBarActiveTintColor: colors.green,
        tabBarActiveBackgroundColor: colors.cream,
        tabBarInactiveTintColor: colors.muted,
      }}
    >
      <MainTabs.Screen
        name="MapTab"
        component={MapNavigator}
        options={{ title: 'Map' }}
      />
      <MainTabs.Screen
        name="MyPinsTab"
        component={MyPinsNavigator}
        options={{ title: 'My Pins' }}
      />
      <MainTabs.Screen
        name="ProfileTab"
        component={ProfileNavigator}
        options={{ title: 'Profile' }}
      />
    </MainTabs.Navigator>
  );
}

export function RootNavigator() {
  const { isAuthenticated } = useAuth();
  const [entered, setEntered] = useState(false);
  if (!entered) {
    return <LandingScreen onContinue={() => setEntered(true)} />;
  }
  return isAuthenticated ? <MainNavigator /> : <AuthNavigator />;
}
