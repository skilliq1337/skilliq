import React from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import {
  formatStartupErrorReport,
  recordStartupError,
  type SanitizedStartupError,
} from '../utils/startupDiagnostics.ts';

interface Props {
  children: React.ReactNode;
}

interface State {
  error: SanitizedStartupError | null;
}

/**
 * Top-level React error boundary preventing silent startup crashes.
 * Displays only sanitized error metadata (never tokens, API keys, emails, or personal data).
 */
export class StartupErrorBoundary extends React.Component<Props, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: unknown): State {
    return {
      error: recordStartupError(error, { isFatal: true }),
    };
  }

  componentDidCatch(error: unknown): void {
    const sanitized = recordStartupError(error, { isFatal: true });
    console.error('[SKILLIQ StartupError]', formatStartupErrorReport(sanitized));
  }

  private handleRetry = () => {
    this.setState({ error: null });
  };

  render(): React.ReactNode {
    if (!this.state.error) {
      return this.props.children;
    }

    return (
      <View style={styles.root}>
        <ScrollView contentContainerStyle={styles.card}>
          <Text style={styles.title}>SKILLIQ could not start</Text>
          <Text style={styles.subtitle}>
            A startup error interrupted the app. Please share the safe diagnostic summary below if
            the issue continues. No passwords, tokens, or personal data are included.
          </Text>
          <View style={styles.box}>
            <Text style={styles.mono} selectable>
              {formatStartupErrorReport(this.state.error)}
            </Text>
          </View>
          <Pressable onPress={this.handleRetry} style={styles.button}>
            <Text style={styles.buttonText}>Try Again</Text>
          </Pressable>
        </ScrollView>
      </View>
    );
  }
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: '#060913',
    justifyContent: 'center',
    padding: 20,
  },
  card: {
    flexGrow: 1,
    justifyContent: 'center',
    gap: 14,
  },
  title: {
    color: '#F8FAFC',
    fontSize: 22,
    fontWeight: '800',
  },
  subtitle: {
    color: '#94A3B8',
    fontSize: 14,
    lineHeight: 20,
  },
  box: {
    backgroundColor: '#0B1120',
    borderColor: '#1E293B',
    borderWidth: 1,
    borderRadius: 12,
    padding: 14,
  },
  mono: {
    color: '#E2E8F0',
    fontSize: 12,
    lineHeight: 18,
  },
  button: {
    backgroundColor: '#3B82F6',
    borderRadius: 12,
    paddingVertical: 14,
    alignItems: 'center',
  },
  buttonText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '700',
  },
});
