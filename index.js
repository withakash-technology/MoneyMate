// App entry. The widget task handler has to be registered here, outside React,
// so Android can redraw the widget while the app is closed.
import 'expo-router/entry';
import { registerWidget } from './lib/widget';

registerWidget();
