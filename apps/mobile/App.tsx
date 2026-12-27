import { Ionicons } from '@expo/vector-icons';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import {
  createNavigationContainerRef,
  DarkTheme,
  DefaultTheme,
  NavigationContainer,
} from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import Constants from 'expo-constants';
import { StatusBar } from 'expo-status-bar';
import AsyncStorage from '@react-native-async-storage/async-storage';
import React from 'react';
import { ActivityIndicator, View } from 'react-native';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  fetchMobileCourseLessons,
  markMobileNotificationRead,
  subscribeMobileNotifications,
  upsertMobileTelemetry,
} from './src/services/mobileFirestore.ts';
import {
  ensureStudyNotificationsConfigured,
  presentImmediateStudyNotification,
  syncDailyStudyReminderSchedule,
} from './src/services/mobileNotifications.ts';
import { MobileNotificationHost, useMobileNotify } from './src/components/MobileNotificationHost.tsx';
import { StartupErrorBoundary } from './src/components/StartupErrorBoundary.tsx';
import { MobileAppProvider, useMobileApp } from './src/context/MobileAppContext.tsx';
import { AuthScreen } from './src/screens/AuthScreen.tsx';
import { CommunityScreen } from './src/screens/CommunityScreen.tsx';
import { ExploreScreen } from './src/screens/ExploreScreen.tsx';
import { MyLearningScreen } from './src/screens/MyLearningScreen.tsx';
import { ProfileScreen } from './src/screens/ProfileScreen.tsx';
import { SettingsScreen } from './src/screens/SettingsScreen.tsx';
import { VideoPlayerScreen } from './src/screens/VideoPlayerScreen.tsx';
import { WelcomeScreen } from './src/screens/WelcomeScreen.tsx';
import { setStartupPhase } from './src/utils/startupDiagnostics.ts';

type RootStackParamList = {
  Tabs: { screen?: keyof TabParamList } | undefined;
  Player: undefined;
  MyLearning: undefined;
  Community: undefined;
  Auth: undefined;
};

type TabParamList = {
  Courses: undefined;
  Projects: undefined;
  MasterClass: undefined;
  Profile: undefined;
  Settings: undefined;
};

const Stack = createNativeStackNavigator<RootStackParamList>();
const Tab = createBottomTabNavigator<TabParamList>();
const navigationRef = createNavigationContainerRef<RootStackParamList>();

function MainTabs({
  onOpenPlayer,
  onOpenAuth,
  onOpenMyLearning,
  onOpenCommunity,
}: {
  onOpenPlayer: () => void;
  onOpenAuth: () => void;
  onOpenMyLearning: () => void;
  onOpenCommunity: () => void;
}) {
  const { palette, ms } = useMobileApp();
  const insets = useSafeAreaInsets();
  const bottomPad = Math.max(insets.bottom, 8);

  return (
    <Tab.Navigator
      screenOptions={({ route }) => ({
        headerShown: false,
        tabBarActiveTintColor: palette.accent,
        tabBarInactiveTintColor: palette.textMuted,
        tabBarHideOnKeyboard: true,
        tabBarLabelStyle: {
          fontSize: 10.5,
          fontWeight: '600',
          marginTop: -2,
        },
        tabBarStyle: {
          backgroundColor: palette.tabBar,
          borderTopColor: palette.border,
          height: 58 + bottomPad,
          paddingBottom: bottomPad,
          paddingTop: 6,
        },
        tabBarIcon: ({ color, size, focused }) => {
          let iconName: keyof typeof Ionicons.glyphMap = 'book-outline';
          if (route.name === 'Courses') iconName = focused ? 'book' : 'book-outline';
          if (route.name === 'Projects') iconName = focused ? 'folder' : 'folder-outline';
          if (route.name === 'MasterClass') iconName = focused ? 'videocam' : 'videocam-outline';
          if (route.name === 'Profile') iconName = focused ? 'person' : 'person-outline';
          if (route.name === 'Settings') iconName = focused ? 'settings' : 'settings-outline';
          return <Ionicons name={iconName} size={Math.min(size, 22)} color={color} />;
        },
      })}
    >
      <Tab.Screen name="Courses" options={{ title: ms.tabs.courses }}>
        {({ navigation }) => (
          <ExploreScreen
            mode="courses"
            onOpenPlayer={onOpenPlayer}
            onOpenAuth={onOpenAuth}
            onOpenMyLearning={onOpenMyLearning}
            onOpenCommunity={onOpenCommunity}
            onOpenProfile={() => navigation.navigate('Profile')}
          />
        )}
      </Tab.Screen>
      <Tab.Screen name="Projects" options={{ title: ms.tabs.projects }}>
        {({ navigation }) => (
          <ExploreScreen
            mode="projects"
            onOpenPlayer={onOpenPlayer}
            onOpenAuth={onOpenAuth}
            onOpenMyLearning={onOpenMyLearning}
            onOpenCommunity={onOpenCommunity}
            onOpenProfile={() => navigation.navigate('Profile')}
          />
        )}
      </Tab.Screen>
      <Tab.Screen name="MasterClass" options={{ title: ms.tabs.masterclass }}>
        {({ navigation }) => (
          <ExploreScreen
            mode="masterclasses"
            onOpenPlayer={onOpenPlayer}
            onOpenAuth={onOpenAuth}
            onOpenMyLearning={onOpenMyLearning}
            onOpenCommunity={onOpenCommunity}
            onOpenProfile={() => navigation.navigate('Profile')}
          />
        )}
      </Tab.Screen>
      <Tab.Screen name="Profile" options={{ title: ms.tabs.profile }}>
        {() => (
          <ProfileScreen
            onOpenAuth={onOpenAuth}
            onOpenMyLearning={onOpenMyLearning}
            onOpenCommunity={onOpenCommunity}
            onOpenPlayer={onOpenPlayer}
          />
        )}
      </Tab.Screen>
      <Tab.Screen name="Settings" options={{ title: ms.tabs.settings }}>
        {({ navigation }) => (
          <SettingsScreen
            onOpenAuth={onOpenAuth}
            onOpenProfile={() => navigation.navigate('Profile')}
            onOpenMyLearning={onOpenMyLearning}
            onOpenCommunity={onOpenCommunity}
            onOpenPlayer={onOpenPlayer}
          />
        )}
      </Tab.Screen>
    </Tab.Navigator>
  );
}

function MobileNavigator() {
  const {
    theme,
    palette,
    user,
    authLoading,
    welcomeSeen,
    welcomeLoading,
    markWelcomeSeen,
  } = useMobileApp();

  if (authLoading || welcomeLoading) {
    return (
      <View
        style={{
          flex: 1,
          backgroundColor: palette.background,
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <StatusBar style={theme === 'dark' ? 'light' : 'dark'} />
        <ActivityIndicator size="large" color={palette.accent} />
      </View>
    );
  }

  // First-install onboarding only
  if (!welcomeSeen) {
    return (
      <>
        <StatusBar style={theme === 'dark' ? 'light' : 'dark'} />
        <WelcomeScreen onFinish={() => void markWelcomeSeen()} />
      </>
    );
  }

  // Users must sign in before accessing Courses, Projects, and MasterClass
  if (!user) {
    return (
      <>
        <StatusBar style={theme === 'dark' ? 'light' : 'dark'} />
        <AuthScreen />
      </>
    );
  }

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
    <NavigationContainer ref={navigationRef} theme={navTheme}>
      <StatusBar style={theme === 'dark' ? 'light' : 'dark'} />
      <Stack.Navigator screenOptions={{ headerShown: false }}>
        <Stack.Screen name="Tabs">
          {({ navigation }) => (
            <MainTabs
              onOpenPlayer={() => navigation.navigate('Player')}
              onOpenAuth={() => navigation.navigate('Auth')}
              onOpenMyLearning={() => navigation.navigate('MyLearning')}
              onOpenCommunity={() => navigation.navigate('Community')}
            />
          )}
        </Stack.Screen>
        <Stack.Screen
          name="Player"
          options={{ animation: 'slide_from_bottom' }}
        >
          {({ navigation }) => (
            <VideoPlayerScreen
              onClose={() => navigation.goBack()}
              onOpenCertificates={() => navigation.navigate('Tabs', { screen: 'Profile' })}
            />
          )}
        </Stack.Screen>
        <Stack.Screen name="MyLearning">
          {({ navigation }) => (
            <MyLearningScreen
              onOpenPlayer={() => navigation.navigate('Player')}
              onOpenAuth={() => navigation.navigate('Auth')}
              onBack={() => navigation.goBack()}
            />
          )}
        </Stack.Screen>
        <Stack.Screen name="Community">
          {({ navigation }) => (
            <CommunityScreen
              onOpenAuth={() => navigation.navigate('Auth')}
              onBack={() => navigation.goBack()}
            />
          )}
        </Stack.Screen>
        <Stack.Screen
          name="Auth"
          options={{ presentation: 'modal', animation: 'slide_from_bottom' }}
        >
          {({ navigation }) => (
            <AuthScreen
              isModal
              onDone={() => navigation.goBack()}
            />
          )}
        </Stack.Screen>
      </Stack.Navigator>
    </NavigationContainer>
  );
}

const LAST_REMINDER_DATE_KEY = 'skilliq_mobile_last_reminder_date';

function DailyStudyReminderCheck() {
  const {
    user,
    profile,
    reminderTime,
    welcomeSeen,
    catalogLoading,
    courses,
    enrollments,
    courseProgress,
    setActivePlayback,
    ms,
  } = useMobileApp();
  const { showToast } = useMobileNotify();
  const checkedRef = React.useRef<string | null>(null);
  const promptedUidRef = React.useRef<string | null>(null);
  const momentumNudgedRef = React.useRef<string | null>(null);

  // Automatically keep OS-level daily scheduled notification synced (works whether app is open or closed)
  React.useEffect(() => {
    void ensureStudyNotificationsConfigured();
    if (!user || !welcomeSeen) return;
    const enabled = profile?.desktopNotifications ?? true;
    const dailyMins = profile?.studyPreferences?.dailyGoalMinutes ?? 30;
    const shouldPrompt = enabled && promptedUidRef.current !== user.uid;
    if (shouldPrompt) {
      promptedUidRef.current = user.uid;
    }
    void syncDailyStudyReminderSchedule({
      enabled,
      time: reminderTime,
      title: ms.settings.dailyReminderTitle,
      body: ms.settings.dailyReminderMsg(dailyMins),
      promptPermission: shouldPrompt,
    });
  }, [
    user,
    welcomeSeen,
    profile?.desktopNotifications,
    profile?.studyPreferences?.dailyGoalMinutes,
    reminderTime,
    ms.settings,
  ]);

  // Immediate foreground reminder when app is opened at or after reminderTime
  React.useEffect(() => {
    if (!user || !welcomeSeen) return;
    if (!(profile?.desktopNotifications ?? true)) return;
    const now = new Date();
    const todayKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
    const checkSignature = `${user.uid}:${todayKey}:${reminderTime}`;
    if (checkedRef.current === checkSignature) return;

    const nowHm = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
    if (nowHm < reminderTime) return;

    let cancelled = false;
    void AsyncStorage.getItem(LAST_REMINDER_DATE_KEY)
      .then((lastDate) => {
        if (cancelled || lastDate === todayKey) return;
        checkedRef.current = checkSignature;
        void AsyncStorage.setItem(LAST_REMINDER_DATE_KEY, todayKey).catch(() => {});
        const dailyMins = profile?.studyPreferences?.dailyGoalMinutes ?? 30;
        showToast({
          tone: 'info',
          title: ms.settings.dailyReminderTitle,
          message: ms.settings.dailyReminderMsg(dailyMins),
          durationMs: 6500,
        });
      })
      .catch(() => {});

    return () => {
      cancelled = true;
    };
  }, [
    user,
    welcomeSeen,
    profile?.desktopNotifications,
    profile?.studyPreferences?.dailyGoalMinutes,
    reminderTime,
    ms.settings,
    showToast,
  ]);

  // Automatic in-session "Keep Learning" nudge when user has an in-progress course
  React.useEffect(() => {
    if (!user || !welcomeSeen || catalogLoading) return;
    if (profile?.desktopNotifications === false) return;
    if (momentumNudgedRef.current === user.uid) return;
    if (enrollments.length === 0 || courses.length === 0) return;

    const candidate = enrollments
      .map((enrollment) => {
        const course = courses.find((c) => c.id === enrollment.courseId);
        if (!course) return null;
        const pct = courseProgress[course.id]?.progressPercent ?? 0;
        if (pct >= 100) return null;
        return { enrollment, course, pct };
      })
      .filter((x): x is NonNullable<typeof x> => Boolean(x))
      .sort((a, b) => b.pct - a.pct)[0];

    if (!candidate) return;

    momentumNudgedRef.current = user.uid;
    const timer = setTimeout(() => {
      showToast({
        tone: 'info',
        title: ms.settings.keepLearningTitle,
        message: ms.settings.keepLearningMsg(
          candidate.course.title,
          candidate.pct,
          profile?.streakDays ?? 0
        ),
        durationMs: 7500,
        actionLabel: ms.settings.resumeCourseBtn,
        onAction: () => {
          void fetchMobileCourseLessons(candidate.course.id)
            .then((lessons) => {
              const target =
                lessons.find((l) => l.id === candidate.enrollment.currentLessonId) ||
                lessons.find((l) => l.isAvailable) ||
                lessons[0];
              setActivePlayback({
                itemType: 'course',
                course: candidate.course,
                lessons,
                lesson: target,
              });
              if (navigationRef.isReady()) {
                navigationRef.navigate('Player');
              }
            })
            .catch(() => {});
        },
      });
    }, 3500);

    return () => clearTimeout(timer);
  }, [
    user,
    welcomeSeen,
    catalogLoading,
    courses,
    enrollments,
    courseProgress,
    profile?.desktopNotifications,
    profile?.streakDays,
    ms.settings,
    setActivePlayback,
    showToast,
  ]);

  return null;
}

function MobileTelemetryAndPushBridge() {
  const { user, isOnline } = useMobileApp();
  const { showToast } = useMobileNotify();
  const seenIdsRef = React.useRef<Set<string>>(new Set());
  const telemetrySentUidRef = React.useRef<string | null>(null);

  React.useEffect(() => {
    if (!user || !isOnline) return;
    if (telemetrySentUidRef.current === user.uid) return;
    telemetrySentUidRef.current = user.uid;
    const version = Constants.expoConfig?.version || '1.0.4';
    void upsertMobileTelemetry(user.uid, version);
  }, [user, isOnline]);

  React.useEffect(() => {
    if (!user) {
      seenIdsRef.current.clear();
      telemetrySentUidRef.current = null;
      return;
    }
    let initialLoad = true;
    const unsub = subscribeMobileNotifications(user.uid, (items) => {
      if (initialLoad) {
        const unreadAdmin = items.filter((n) => !n.read && n.sentByAdmin);
        for (const n of items) seenIdsRef.current.add(n.id);
        initialLoad = false;
        if (unreadAdmin.length > 0) {
          const latest = unreadAdmin[0];
          void presentImmediateStudyNotification({
            title: latest.title,
            body: latest.body,
            kind: latest.kind || 'admin-push',
          });
          showToast({
            tone: latest.kind === 'update' ? 'warning' : 'info',
            title: latest.title,
            message: latest.body,
            durationMs: 7000,
          });
          void markMobileNotificationRead(latest.id);
        }
        return;
      }
      for (const n of items) {
        if (!seenIdsRef.current.has(n.id)) {
          seenIdsRef.current.add(n.id);
          if (!n.read) {
            void presentImmediateStudyNotification({
              title: n.title,
              body: n.body,
              kind: n.kind || 'admin-push',
            });
            showToast({
              tone: n.kind === 'update' ? 'warning' : 'info',
              title: n.title,
              message: n.body,
              durationMs: 7000,
            });
            void markMobileNotificationRead(n.id);
          }
        }
      }
    });
    return () => unsub();
  }, [user, showToast]);

  return null;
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
          <MobileNotificationHost>
            <DailyStudyReminderCheck />
            <MobileTelemetryAndPushBridge />
            <ReadyMarker>
              <MobileNavigator />
            </ReadyMarker>
          </MobileNotificationHost>
        </MobileAppProvider>
      </SafeAreaProvider>
    </StartupErrorBoundary>
  );
}
