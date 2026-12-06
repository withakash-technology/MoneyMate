import { Platform } from 'react-native';

// Keyboard avoiding behaviour for every KeyboardAvoidingView in the app.
// Android: with edge-to-edge (targetSdk 36) the window is not resized by the
// keyboard, so `undefined` left the focused input underneath it. 'height'
// shrinks the view instead. iOS keeps 'padding'.
export const KAV_BEHAVIOR = Platform.OS === 'ios' ? 'padding' : 'height';
