// The parts of react-native-tvos and Android that react-native-web does not have.
import {View} from '../node_modules/react-native-web';
export * from '../node_modules/react-native-web';
export const TVFocusGuideView = View;
export const TVEventHandler = {addListener: () => ({remove: () => undefined})};
export const PermissionsAndroid = {check: async () => false, request: async () => 'denied', RESULTS: {GRANTED: 'granted'}};
