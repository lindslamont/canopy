import React from 'react';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { createStackNavigator } from '@react-navigation/stack';
import { AuthScreen } from '../screens/AuthScreen';
import { EditProfileScreen } from '../screens/EditProfileScreen';
import { MapScreen } from '../screens/MapScreen';
import { MyPinsScreen } from '../screens/MyPinsScreen';
import { PinDetailScreen } from '../screens/PinDetailScreen';
import { ProfileScreen } from '../screens/ProfileScreen';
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

function AuthNavigator() {
  return (
    <AuthStack.Navigator>
      <AuthStack.Screen
        name="Auth"
        component={AuthScreen}
        options={{ title: 'Sign in' }}
      />
    </AuthStack.Navigator>
  );
}

function MapNavigator() {
  return (
    <MapStack.Navigator>
      <MapStack.Screen name="Map" component={MapScreen} />
      <MapStack.Screen
        name="PinDetail"
        component={PinDetailScreen}
        options={{ title: 'Pin' }}
      />
    </MapStack.Navigator>
  );
}

function MyPinsNavigator() {
  return (
    <MyPinsStack.Navigator>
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
    <ProfileStack.Navigator>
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
    <MainTabs.Navigator screenOptions={{ headerShown: false }}>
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
  return isAuthenticated ? <MainNavigator /> : <AuthNavigator />;
}
