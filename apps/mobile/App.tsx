import { Ionicons } from '@expo/vector-icons';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { DarkTheme, DefaultTheme, NavigationContainer } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { StatusBar } from 'expo-status-bar';
import React from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { StartupErrorBoundary } from './src/components/StartupErrorBoundary.tsx';
import { MobileAppProvider, useMobileApp } from './src/context/MobileAppContext.tsx';
import { setStartupPhase } from './src/utils/startupDiagnostics.ts';
import { AuthScreen } from './src/screens/AuthScreen.tsx';
import { CommunityScreen } from './src/screens/CommunityScreen.tsx';
import { ExploreScreen } from './src/screens/ExploreScreen.tsx';
import { MyLearningScreen } from './src/screens/MyLearningScreen.tsx';
import { ProfileScreen } from './src/screens/ProfileScreen.tsx';
import { SettingsScreen } from './src/screens/SettingsScreen.tsx';
import { VideoPlayerScreen } from './src/screens/VideoPlayerScreen.tsx';

type RootStackParamList = {
  Tabs: undefined;
  Player: undefined;
  Auth: undefined;
};

type TabParamList = {
  Explore: undefined;
  MyLearning: undefined;
  Community: undefined;
  Profile: undefined;
  Settings: undefined;
};

const Stack = createNativeStackNavigator<RootStackParamList>();
const Tab = createBottomTabNavigator<TabParamList>();

function MainTabs({
  onOpenPlayer,
  onOpenAuth,
}: {
  onOpenPlayer: () => void;
  onOpenAuth: () => void;
}) {
  const { palette, t } = useMobileApp();

  return (
    <Tab.Navigator
      screenOptions={({ route }) => ({
        headerShown: false,
        tabBarActiveTintColor: palette.accent,
        tabBarInactiveTintColor: palette.textMuted,
        tabBarStyle: {
          backgroundColor: palette.tabBar,
          borderTopColor: palette.border,
          height: 62,
          paddingBottom: 8,
          paddingTop: 6,
        },
        tabBarIcon: ({ color, size, focused }) => {
          let iconName: keyof typeof Ionicons.glyphMap = 'compass-outline';
          if (route.name === 'Explore') iconName = focused ? 'compass' : 'compass-outline';
          if (route.name === 'MyLearning') iconName = focused ? 'book' : 'book-outline';
          if (route.name === 'Community') iconName = focused ? 'chatbubbles' : 'chatbubbles-outline';
          if (route.name === 'Profile') iconName = focused ? 'person' : 'person-outline';
          if (route.name === 'Settings') iconName = focused ? 'settings' : 'settings-outline';
          return <Ionicons name={iconName} size={size} color={color} />;
        },
      })}
    >
      <Tab.Screen name="Explore" options={{ title: t.nav.explore }}>
        {() => <ExploreScreen onOpenPlayer={onOpenPlayer} />}
      </Tab.Screen>
      <Tab.Screen name="MyLearning" options={{ title: t.nav.myLearning }}>
        {() => <MyLearningScreen onOpenPlayer={onOpenPlayer} onOpenAuth={onOpenAuth} />}
      </Tab.Screen>
      <Tab.Screen name="Community" options={{ title: t.nav.community }}>
        {() => <CommunityScreen onOpenAuth={onOpenAuth} />}
      </Tab.Screen>
      <Tab.Screen name="Profile" options={{ title: t.nav.profile }}>
        {() => <ProfileScreen onOpenAuth={onOpenAuth} />}
      </Tab.Screen>
      <Tab.Screen name="Settings" options={{ title: t.nav.settings }}>
        {() => <SettingsScreen onOpenAuth={onOpenAuth} />}
      </Tab.Screen>
    </Tab.Navigator>
  );
}

function MobileNavigator() {
  const { theme, palette } = useMobileApp();

  const navTheme =
    theme === 'dark'
      ? {
          ...DarkTheme,
          colors: {
            ...DarkTheme.colors,
            background: palette.background,
            card: palette.surface,
            border: palette.border,
            primary: palette.accent,
            text: palette.textPrimary,
          },
        }
      : {
          ...DefaultTheme,
          colors: {
            ...DefaultTheme.colors,
            background: palette.background,
            card: palette.surface,
            border: palette.border,
            primary: palette.accent,
            text: palette.textPrimary,
          },
        };

  return (
    <NavigationContainer theme={navTheme}>
      <StatusBar style={theme === 'dark' ? 'light' : 'dark'} />
      <Stack.Navigator screenOptions={{ headerShown: false }}>
        <Stack.Screen name="Tabs">
          {({ navigation }) => (
            <MainTabs
              onOpenPlayer={() => navigation.navigate('Player')}
              onOpenAuth={() => navigation.navigate('Auth')}
            />
          )}
        </Stack.Screen>
        <Stack.Screen
          name="Player"
          options={{ animation: 'slide_from_bottom' }}
        >
          {({ navigation }) => <VideoPlayerScreen onClose={() => navigation.goBack()} />}
        </Stack.Screen>
        <Stack.Screen
          name="Auth"
          options={{ presentation: 'modal', animation: 'slide_from_bottom' }}
        >
          {({ navigation }) => <AuthScreen onDone={() => navigation.goBack()} />}
        </Stack.Screen>
      </Stack.Navigator>
    </NavigationContainer>
  );
}

function ReadyMarker({ children }: { children: React.ReactNode }) {
  React.useEffect(() => {
    setStartupPhase('ready');
  }, []);
  return <>{children}</>;
}

export default function App() {
  setStartupPhase('app-mount');
  return (
    <StartupErrorBoundary>
      <SafeAreaProvider>
        <MobileAppProvider>
          <ReadyMarker>
            <MobileNavigator />
          </ReadyMarker>
        </MobileAppProvider>
      </SafeAreaProvider>
    </StartupErrorBoundary>
  );
}
