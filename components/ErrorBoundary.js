import React from 'react';
import { View, Text, Pressable } from 'react-native';
import { logError } from '../lib/log';

// Last line of defence: a render crash shows a recovery screen instead of a
// white screen, and is reported (scrubbed). Colours are literal because the
// theme itself may be what crashed.
export default class ErrorBoundary extends React.Component {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(error, info) {
    logError('ErrorBoundary', error, { componentStack: info?.componentStack });
  }

  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <View style={{ flex: 1, backgroundColor: '#141414', alignItems: 'center', justifyContent: 'center', padding: 32 }}>
        <Text style={{ color: '#FFFFFF', fontSize: 20, fontWeight: '600', marginBottom: 8 }}>Something went wrong</Text>
        <Text style={{ color: '#A0A0A0', fontSize: 14, textAlign: 'center', marginBottom: 24 }}>
          Your data is safe. Try again, and if it keeps happening restart the app.
        </Text>
        <Pressable
          accessibilityRole="button"
          onPress={() => this.setState({ failed: false })}
          style={{ backgroundColor: '#F32716', paddingVertical: 12, paddingHorizontal: 28, borderRadius: 14 }}
        >
          <Text style={{ color: '#FFFFFF', fontWeight: '600' }}>Try again</Text>
        </Pressable>
      </View>
    );
  }
}
